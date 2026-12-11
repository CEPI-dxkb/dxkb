import { http, HttpResponse } from "msw";

import {
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";

import { GET } from "../[...path]/route";

const workspaceApiUrl = "https://workspace.test/services/Workspace";
const shockUrl = "https://shock.test/node/abc";
const mebibyte = 1024 * 1024;
/** 16 bytes, so a whole number of lines fills each power-of-two limit exactly. */
const line = "0123456789abcde\n";

beforeEach(() => {
  process.env.WORKSPACE_API_URL = workspaceApiUrl;
  setTestSession({ token: "alice-token", userId: "alice", realm: "bvbrc" });
});

afterEach(() => {
  delete process.env.WORKSPACE_API_URL;
});

/** A file of `bytes` bytes (whole lines), served by the real download path. */
function storedFile(bytes: number): void {
  server.use(
    http.post(workspaceApiUrl, () =>
      HttpResponse.json({ id: 1, result: [[shockUrl]], jsonrpc: "2.0" }),
    ),
    http.get(shockUrl, () => new HttpResponse(line.repeat(bytes / line.length))),
  );
}

async function preview(maxBytes?: string): Promise<Response> {
  return GET(
    mockNextRequest({
      url: "http://localhost:3019/api/workspace/preview/alice@bvbrc/home/reads.txt",
      searchParams: maxBytes === undefined ? undefined : { maxBytes },
    }),
    makeRouteContext({ path: ["alice@bvbrc", "home", "reads.txt"] }),
  );
}

// The bound on what one preview reads into memory. An empty `?maxBytes=` is
// left out: it reads as 0 and is clamped to 1 byte, not the default.
describe("GET /api/workspace/preview maxBytes clamp", () => {
  it.each([undefined, "lots"])(
    "reads 2 MB when maxBytes is %j",
    async (maxBytes) => {
      storedFile(3 * mebibyte);

      const response = await preview(maxBytes);

      expect(response.headers.get("X-Truncated")).toBe("true");
      expect((await response.arrayBuffer()).byteLength).toBe(2 * mebibyte);
    },
  );

  it("never reads more than 10 MB, whatever the caller asks for", async () => {
    storedFile(11 * mebibyte);

    const response = await preview(String(100 * mebibyte));

    expect(response.headers.get("X-Truncated")).toBe("true");
    expect((await response.arrayBuffer()).byteLength).toBe(10 * mebibyte);
  });

  it.each(["0", "-5"])(
    "reads at least 1 byte when maxBytes is %s",
    async (maxBytes) => {
      storedFile(line.length);

      const response = await preview(maxBytes);

      expect(response.headers.get("X-Truncated")).toBe("true");
      expect(await response.text()).toBe("0");
    },
  );

  it("sends Range: bytes=0-<maxBytes> to Shock and handles 206 Partial Content", async () => {
    const seenRanges: (string | null)[] = [];
    const totalBytes = 3 * mebibyte;
    const fullContent = line.repeat(totalBytes / line.length);
    server.use(
      http.post(workspaceApiUrl, () =>
        HttpResponse.json({ id: 1, result: [[shockUrl]], jsonrpc: "2.0" }),
      ),
      http.get(shockUrl, ({ request }) => {
        const range = request.headers.get("range");
        seenRanges.push(range);
        const match = /^bytes=0-(\d+)$/.exec(range ?? "");
        const end = match ? Math.min(Number(match[1]), totalBytes - 1) : totalBytes - 1;
        const slice = fullContent.slice(0, end + 1);
        return new HttpResponse(slice, {
          status: 206,
          headers: {
            "Content-Range": `bytes 0-${String(end)}/${String(totalBytes)}`,
            "Content-Length": String(slice.length),
          },
        });
      }),
    );

    const response = await preview(String(mebibyte));

    expect(seenRanges).toEqual([`bytes=0-${String(mebibyte)}`]);
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Truncated")).toBe("true");
    expect((await response.arrayBuffer()).byteLength).toBe(mebibyte);
  });
});
