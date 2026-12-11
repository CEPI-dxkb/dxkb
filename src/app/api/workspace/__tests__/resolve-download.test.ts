import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { setTestSession, clearTestCookies } from "@/test-helpers/api-route-helpers";
import {
  maintenancePage,
  maintenanceSummary,
  shortenTimeouts,
  stalledBodyUntilAborted,
} from "@/test-helpers/upstream-failures";
import {
  buildWorkspacePath,
  resolveWorkspaceDownload,
  workspaceFileHeaders,
  workspaceFileSandbox,
  type ResolvedDownload,
} from "../resolve-download";

const workspaceApiUrl = "http://mock-workspace-api";
const shockUrl = "http://mock-shock/download/abc123";

beforeEach(() => {
  process.env.WORKSPACE_API_URL = workspaceApiUrl;
  clearTestCookies();
  setTestSession({ token: "user-token" });
});

afterEach(() => {
  delete process.env.WORKSPACE_API_URL;
  vi.restoreAllMocks();
});

describe("buildWorkspacePath", () => {
  it("preserves a literal %2F inside a segment as one segment, not a new separator", () => {
    // A second decode would turn "%2F" into a real "/", splitting the path.
    expect(
      buildWorkspacePath(["alice@bvbrc", "home", "weird%2Ffile.pdb"]),
    ).toBe("/alice@bvbrc/home/weird%2Ffile.pdb");
  });

  it("preserves literal percent text that is not valid percent-encoding", () => {
    expect(buildWorkspacePath(["alice@bvbrc", "100%done.pdb"])).toBe(
      "/alice@bvbrc/100%done.pdb",
    );
  });
});

describe("workspaceFileSandbox", () => {
  it("lets HTML run script, but never as the app origin", () => {
    const policy = workspaceFileSandbox("text/html");
    expect(policy).toBe("sandbox allow-scripts allow-popups");
    expect(policy).not.toContain("allow-same-origin");
  });

  it.each([
    "image/svg+xml",
    "text/xml",
    "text/plain",
    "image/png",
    "application/json",
    "application/octet-stream",
  ])("gives %s a sandbox with no script at all", (contentType) => {
    expect(workspaceFileSandbox(contentType)).toBe("sandbox");
  });

  it("leaves PDF unsandboxed, since Chrome's PDF viewer refuses any sandbox", () => {
    expect(workspaceFileSandbox("application/pdf")).toBeNull();
  });
});

describe("workspaceFileHeaders", () => {
  it("serves inline with nosniff and the type's sandbox", () => {
    expect(workspaceFileHeaders("report.html", "text/html")).toEqual({
      "Content-Type": "text/html",
      "Content-Disposition": 'inline; filename="report.html"',
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox allow-scripts allow-popups",
    });
  });

  it("omits the CSP for PDF but keeps nosniff", () => {
    const headers = workspaceFileHeaders("paper.pdf", "application/pdf");
    expect(headers).not.toHaveProperty("Content-Security-Policy");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });
});

describe("resolveWorkspaceDownload", () => {
  it("sends a segment containing literal %2F to the backend as one intact path, and uses it as the filename", async () => {
    let capturedBody: { params?: [{ objects?: string[] }] } | undefined;

    server.use(
      http.post(workspaceApiUrl, async ({ request }) => {
        capturedBody = (await request.json()) as typeof capturedBody;
        return HttpResponse.json({
          jsonrpc: "2.0",
          id: 1,
          result: [[shockUrl]],
        });
      }),
      http.get(shockUrl, () =>
        HttpResponse.text("file content", {
          headers: { "Content-Length": "12" },
        }),
      ),
    );

    const result = await resolveWorkspaceDownload([
      "alice@bvbrc",
      "home",
      "weird%2Ffile.pdb",
    ]);

    expect(capturedBody?.params?.[0]?.objects).toEqual([
      "/alice@bvbrc/home/weird%2Ffile.pdb",
    ]);
    expect("shockResponse" in result && result.filename).toBe(
      "weird%2Ffile.pdb",
    );
  });

  it("sends literal percent text through unchanged", async () => {
    let capturedBody: { params?: [{ objects?: string[] }] } | undefined;

    server.use(
      http.post(workspaceApiUrl, async ({ request }) => {
        capturedBody = (await request.json()) as typeof capturedBody;
        return HttpResponse.json({
          jsonrpc: "2.0",
          id: 1,
          result: [[shockUrl]],
        });
      }),
      http.get(shockUrl, () => HttpResponse.text("data")),
    );

    await resolveWorkspaceDownload(["alice@bvbrc", "100%done.pdb"]);

    expect(capturedBody?.params?.[0]?.objects).toEqual([
      "/alice@bvbrc/100%done.pdb",
    ]);
  });

  it("returns 401 when there is no session", async () => {
    clearTestCookies();

    const result = await resolveWorkspaceDownload(["alice@bvbrc", "file.pdb"]);

    expect("status" in result && result.status).toBe(401);
  });

  it("answers a missing object with 404 and the Workspace's own message", async () => {
    server.use(
      http.post(workspaceApiUrl, () =>
        HttpResponse.json(
          {
            jsonrpc: "2.0",
            id: 1,
            error: { code: -32603, message: "_ERROR_Object not found!_" },
          },
          { status: 500 },
        ),
      ),
    );

    const result = await resolveWorkspaceDownload(["alice@bvbrc", "gone.pdb"]);

    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "Object not found!",
      code: "not_found",
    });
  });

  it("answers a maintenance page with its status and title, never the HTML", async () => {
    server.use(
      http.post(
        workspaceApiUrl,
        () =>
          new HttpResponse(
            "<!doctype html><title>Site Maintenance</title><h1>Back soon</h1>",
            {
              status: 503,
              statusText: "Service Unavailable",
              headers: { "Content-Type": "text/html" },
            },
          ),
      ),
    );

    const result = await resolveWorkspaceDownload(["alice@bvbrc", "file.pdb"]);

    const response = result as Response;
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: string; code: string };
    expect(body.code).toBe("upstream");
    expect(body.error).toMatch(/is unavailable \(HTTP 503.*Site Maintenance/);
    expect(body.error).not.toMatch(/<[a-z!]/i);
  });

  it("answers an error body that times out with 504, not the bare HTTP 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // MSW does not tie the request signal to a mocked body, so the stream errors as undici's does mid-body.
    server.use(
      http.post(
        workspaceApiUrl,
        () =>
          new HttpResponse(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('{"error":'));
                controller.error(
                  new DOMException("The operation was aborted due to timeout", "TimeoutError"),
                );
              },
            }),
            { status: 500 },
          ),
      ),
    );

    await expect(
      resolveWorkspaceDownload(["alice@bvbrc", "file.pdb"]),
    ).rejects.toMatchObject({
      name: "UpstreamError",
      status: 504,
      message: "The BV-BRC workspace service did not respond (timed out after 30 s).",
    });
  });

  describe("when file storage fails", () => {
    function workspaceResolves(shock: () => Response) {
      server.use(
        http.post(workspaceApiUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
        ),
        http.get(shockUrl, shock),
      );
    }

    async function answer() {
      const result = await resolveWorkspaceDownload(["alice@bvbrc", "file.pdb"]);
      expect(result).toBeInstanceOf(Response);
      const response = result as Response;
      return {
        status: response.status,
        body: (await response.json()) as { error: string; code: string },
      };
    }

    it("keeps a 403 and Shock's own reason, naming file storage", async () => {
      workspaceResolves(() =>
        HttpResponse.json(
          {
            data: null,
            error: ["User Does Not Have Permission to perform this action"],
            status: 403,
          },
          { status: 403, statusText: "Forbidden" },
        ),
      );

      const { status, body } = await answer();

      expect(status).toBe(403);
      expect(body).toEqual({
        error:
          "The BV-BRC file storage service rejected the request (HTTP 403 Forbidden: User Does Not Have Permission to perform this action).",
        code: "forbidden",
      });
      expect(body.error).not.toContain("mock-shock");
    });

    it("keeps a 404 when the node is gone", async () => {
      workspaceResolves(() =>
        HttpResponse.json(
          { data: null, error: ["Node not found"], status: 404 },
          { status: 404, statusText: "Not Found" },
        ),
      );

      const { status, body } = await answer();

      expect(status).toBe(404);
      expect(body).toEqual({
        error:
          "The BV-BRC file storage service rejected the request (HTTP 404 Not Found: Node not found).",
        code: "not_found",
      });
    });

    it("leaves a body that is not Shock's JSON as it arrives", async () => {
      workspaceResolves(
        () =>
          new HttpResponse("no access to this node", {
            status: 403,
            statusText: "Forbidden",
            headers: { "Content-Type": "text/plain" },
          }),
      );

      const { status, body } = await answer();

      expect(status).toBe(403);
      expect(body.error).toBe(
        "The BV-BRC file storage service rejected the request (HTTP 403 Forbidden: no access to this node).",
      );
    });

    it("answers a maintenance page with 503 and its title, never the HTML", async () => {
      workspaceResolves(() => maintenancePage());

      const { status, body } = await answer();

      expect(status).toBe(503);
      expect(body.code).toBe("upstream");
      expect(body.error).toBe(
        `The BV-BRC file storage service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      );
      expect(body.error).not.toMatch(/<[a-z!]/i);
    });

    it.each([
      [
        500,
        "Internal Server Error",
        502,
        "The BV-BRC file storage service is unavailable (HTTP 500 Internal Server Error).",
      ],
      [
        504,
        "Gateway Timeout",
        504,
        "The BV-BRC file storage service did not respond (HTTP 504 Gateway Timeout).",
      ],
    ])(
      "answers an upstream %i (%s) as %i",
      async (shockStatus, statusText, status, error) => {
        workspaceResolves(
          () => new HttpResponse(null, { status: shockStatus, statusText }),
        );

        const answered = await answer();

        expect(answered.status).toBe(status);
        expect(answered.body).toEqual({ error, code: "upstream" });
      },
    );

    it.each([
      '{"data":null,"error":[],"status":500}',
      '{"data":null,"error":[42,"  "],"status":500}',
    ])(
      "shows only the status when Shock's error list has no message: %s",
      async (shockBody) => {
        workspaceResolves(
          () =>
            new HttpResponse(shockBody, {
              status: 500,
              statusText: "Internal Server Error",
              headers: { "Content-Type": "application/json" },
            }),
        );

        const answered = await answer();

        expect(answered.status).toBe(502);
        expect(answered.body).toEqual({
          error:
            "The BV-BRC file storage service is unavailable (HTTP 500 Internal Server Error).",
          code: "upstream",
        });
      },
    );

    it("keeps the status when the error body never finishes", async () => {
      // 150 ms leaves room for the headers; the body read then has its own budget.
      shortenTimeouts(150);
      // Headers arrive, then the body stalls until the request is aborted.
      let shockRequest: Request | undefined;
      server.use(
        http.post(workspaceApiUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
        ),
        http.get(shockUrl, ({ request }) => {
          shockRequest = request;
          const stalled = stalledBodyUntilAborted({ request });
          return new HttpResponse(stalled.body, {
            status: 403,
            statusText: "Forbidden",
            headers: { "Content-Type": "application/json" },
          });
        }),
      );

      const { status, body } = await answer();

      expect(status).toBe(403);
      expect(body).toEqual({
        error:
          "The BV-BRC file storage service rejected the request (HTTP 403 Forbidden).",
        code: "forbidden",
      });
      // The request is torn down, not merely given up on: a `Promise.race` would leave it open.
      expect(shockRequest?.signal.aborted).toBe(true);
    });
  });

  it("never aborts the request of a download it streams", async () => {
    let shockRequest: Request | undefined;
    server.use(
      http.post(workspaceApiUrl, () =>
        HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
      ),
      http.get(shockUrl, ({ request }) => {
        shockRequest = request;
        return HttpResponse.text("file content");
      }),
    );

    const result = await resolveWorkspaceDownload(["alice@bvbrc", "file.pdb"]);

    expect(result).toHaveProperty("shockResponse");
    await expect(
      (result as ResolvedDownload).shockResponse.text(),
    ).resolves.toBe("file content");
    expect(shockRequest?.signal.aborted).toBe(false);
  });

  describe("rangeMaxBytes option", () => {
    it("sends a Range header for 0..rangeMaxBytes and accepts 206 Partial Content", async () => {
      let capturedRange: string | null = null;
      server.use(
        http.post(workspaceApiUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
        ),
        http.get(shockUrl, ({ request }) => {
          capturedRange = request.headers.get("range");
          return new HttpResponse("0123456789x", {
            status: 206,
            headers: {
              "Content-Range": "bytes 0-10/100",
              "Content-Length": "11",
            },
          });
        }),
      );

      const result = await resolveWorkspaceDownload(
        ["alice@bvbrc", "big.txt"],
        { rangeMaxBytes: 10 },
      );

      expect(capturedRange).toBe("bytes=0-10");
      expect(result).toHaveProperty("shockResponse");
      const { shockResponse } = result as ResolvedDownload;
      expect(shockResponse.status).toBe(206);
      await expect(shockResponse.text()).resolves.toBe("0123456789x");
    });

    it("returns an empty 200 response when Shock answers 416 bytes */0 for a 0-byte file", async () => {
      let calls = 0;
      server.use(
        http.post(workspaceApiUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
        ),
        http.get(shockUrl, () => {
          calls += 1;
          return new HttpResponse(null, {
            status: 416,
            headers: { "Content-Range": "bytes */0" },
          });
        }),
      );

      const result = await resolveWorkspaceDownload(
        ["alice@bvbrc", "empty.txt"],
        { rangeMaxBytes: 1024 },
      );

      expect(calls).toBe(1);
      expect(result).toHaveProperty("shockResponse");
      const { shockResponse } = result as ResolvedDownload;
      expect(shockResponse.status).toBe(200);
      expect(shockResponse.headers.get("Content-Length")).toBe("0");
      await expect(shockResponse.text()).resolves.toBe("");
    });

    it("retries without Range when Shock answers 416 without bytes */0", async () => {
      const seenRanges: (string | null)[] = [];
      server.use(
        http.post(workspaceApiUrl, () =>
          HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [[shockUrl]] }),
        ),
        http.get(shockUrl, ({ request }) => {
          const range = request.headers.get("range");
          seenRanges.push(range);
          if (range) {
            return new HttpResponse(null, { status: 416 });
          }
          return HttpResponse.text("fallback body");
        }),
      );

      const result = await resolveWorkspaceDownload(
        ["alice@bvbrc", "file.txt"],
        { rangeMaxBytes: 1024 },
      );

      expect(seenRanges).toEqual(["bytes=0-1024", null]);
      expect(result).toHaveProperty("shockResponse");
      await expect(
        (result as ResolvedDownload).shockResponse.text(),
      ).resolves.toBe("fallback body");
    });
  });
});
