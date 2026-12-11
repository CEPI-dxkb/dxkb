import { http, HttpResponse } from "msw";

import {
  makeRouteContext,
  mockNextRequest,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import {
  connectionRefused,
  connectTimeout,
  maintenancePage,
  maintenanceSummary,
  neverRespond,
  shortenTimeouts,
} from "@/test-helpers/upstream-failures";
import { GET } from "../[...path]/route";

const upstreamUrl = "https://www.bv-brc.org/structure/pdb/1abc.pdb";

function context(path?: string[]) {
  return makeRouteContext({ path });
}

function getStructure(
  path: string[] = ["pdb", "1abc.pdb"],
  headers?: Record<string, string>,
) {
  return GET(
    mockNextRequest({ url: "http://localhost/api/structure/test", headers }),
    context(path),
  );
}

function upstreamAnswers(resolver: Parameters<typeof http.get>[1]) {
  server.use(http.get(upstreamUrl, resolver));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/structure/[...path]", () => {
  it.each([
    {
      path: ["pdb", "1abc.pdb"],
      upstreamPath: "pdb/1abc.pdb",
    },
    {
      path: ["alphafold", "taxa", "71421", "model.cif.gz"],
      upstreamPath: "alphafold/taxa/71421/model.cif",
    },
  ])(
    "proxies $upstreamPath only to the fixed BV-BRC structure origin",
    async ({ path, upstreamPath }) => {
      let userAgent: string | null = null;
      server.use(
        http.get(
          `https://www.bv-brc.org/structure/${upstreamPath}`,
          ({ request }) => {
            userAgent = request.headers.get("User-Agent");
            return new HttpResponse("ATOM", {
              headers: { "Content-Type": "chemical/x-pdb" },
            });
          },
        ),
      );

      const response = await getStructure(path);

      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
      expect(response.headers.get("Content-Type")).toBe("chemical/x-pdb");
      expect(response.headers.has("Content-Length")).toBe(false);
      expect(await response.text()).toBe("ATOM");
      expect(userAgent).toBe("curl/8.7.1");
    },
  );

  it.each<{ path: string[] }>([
    { path: [] },
    { path: ["..", "evil"] },
    { path: ["https://evil.example/model.pdb"] },
  ])("rejects an unsafe path: $path", async ({ path }) => {
    const requests: string[] = [];
    const listener = ({ request }: { request: Request }) => {
      requests.push(request.url);
    };
    server.events.on("request:start", listener);
    try {
      const response = await getStructure(path);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "Invalid structure path",
      });
      expect(requests).toEqual([]);
    } finally {
      server.events.removeListener("request:start", listener);
    }
  });

  it("keeps an upstream 404 as a 404 the file viewer recognises", async () => {
    upstreamAnswers(
      () => new HttpResponse("nope", { status: 404, statusText: "Not Found" }),
    );

    const response = await getStructure();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "BV-BRC structure request failed: 404 Not Found",
    });
  });

  it("names a connect timeout instead of 'fetch failed'", async () => {
    upstreamAnswers(() => {
      throw connectTimeout();
    });

    const response = await getStructure();

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({
      error:
        "The BV-BRC structure file service did not respond (connection timed out after 10 s).",
      code: "upstream",
    });
  });

  it("names a refused connection", async () => {
    upstreamAnswers(() => {
      throw connectionRefused();
    });

    const response = await getStructure();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error:
        "Could not reach the BV-BRC structure file service: connection refused.",
      code: "upstream",
    });
  });

  it("gives up with 504 when the upstream never answers", async () => {
    shortenTimeouts();
    upstreamAnswers(neverRespond);

    const response = await getStructure();

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({
      error:
        "The BV-BRC structure file service did not respond (timed out after 30 s).",
      code: "upstream",
    });
  });

  it("describes a 503 maintenance page by its status and title, never the HTML", async () => {
    upstreamAnswers(() => maintenancePage());

    const response = await getStructure();

    expect(response.status).toBe(503);
    const text = await response.text();
    const { error, code } = JSON.parse(text) as { error: string; code: string };
    expect(error).toBe(
      `The BV-BRC structure file service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
    );
    expect(code).toBe("upstream");
    expect(text).not.toContain("<");
  });

  it("answers an upstream 500 page with 502", async () => {
    upstreamAnswers(() => maintenancePage(500));

    const response = await getStructure();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: `The BV-BRC structure file service is unavailable (HTTP 500 Internal Server Error: ${maintenanceSummary}).`,
      code: "upstream",
    });
  });

  it("answers a Cloudflare 524 with 504", async () => {
    upstreamAnswers(
      () => new HttpResponse("error code: 524", { status: 524 }),
    );

    const response = await getStructure();

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({
      error:
        "The BV-BRC structure file service did not respond (HTTP 524: error code: 524).",
      code: "upstream",
    });
  });

  it("streams a body that outlasts the budget, which bounds only the headers", async () => {
    // A budget of 100 ms leaves the headers room on a loaded machine; the late
    // chunk, at 250 ms, still lands after it.
    shortenTimeouts(100);
    const encoder = new TextEncoder();
    // MSW never aborts a mocked body, so the stream fails itself the way undici
    // would if the request signal has fired by the time the last chunk is due.
    // Without `streamBody` this could only pass falsely if the undici `Request`
    // were garbage-collected inside the window, because MSW's clone signal
    // follows the budget only through undici's WeakRef; the mechanism is also
    // proven deterministically by the `fetcher`-captured signal test in
    // `src/lib/api/__tests__/upstream-failure.test.ts`.
    upstreamAnswers(
      ({ request }) =>
        new HttpResponse(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(encoder.encode("ATOM 1\n"));
              setTimeout(() => {
                if (request.signal.aborted) {
                  controller.error(request.signal.reason);
                  return;
                }
                controller.enqueue(encoder.encode("ATOM 2\n"));
                controller.close();
              }, 250);
            },
          }),
          { headers: { "Content-Type": "chemical/x-pdb" } },
        ),
    );

    const response = await getStructure();

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ATOM 1\nATOM 2\n");
  });

  it("emits a weak ETag and answers 304 Not Modified on matching If-None-Match", async () => {
    upstreamAnswers(
      () =>
        new HttpResponse("ATOM 1\n", {
          headers: {
            "Content-Type": "chemical/x-pdb",
            Vary: "Accept-Encoding",
          },
        }),
    );

    const first = await getStructure();
    const etag = first.headers.get("ETag");

    expect(first.status).toBe(200);
    expect(etag).toMatch(/^W\/"[0-9a-f]{16}"$/);

    const notModified = await getStructure(["pdb", "1abc.pdb"], {
      "If-None-Match": etag ?? "",
    });
    expect(notModified.status).toBe(304);
    expect(notModified.body).toBeNull();
    expect(await notModified.text()).toBe("");
    expect(notModified.headers.get("ETag")).toBe(etag);
    expect(notModified.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(notModified.headers.get("Vary")).toBe("Accept-Encoding");

    const stale = await getStructure(["pdb", "1abc.pdb"], {
      "If-None-Match": 'W/"0000000000000000"',
    });
    expect(stale.status).toBe(200);
    expect(await stale.text()).toBe("ATOM 1\n");
  });

  it("answers a corrupt gzip body with 502 instead of 500", async () => {
    upstreamAnswers(
      () =>
        new HttpResponse(new Uint8Array([0x00, 0x01, 0x02, 0x03]), {
          headers: {
            "Content-Type": "chemical/x-pdb",
            "Content-Encoding": "gzip",
          },
        }),
    );

    const response = await getStructure();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error:
        "The BV-BRC structure file service returned an unreadable response: incorrect header check.",
      code: "upstream",
    });
  });
});
