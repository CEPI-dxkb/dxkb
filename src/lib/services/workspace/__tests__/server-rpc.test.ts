import { http, HttpResponse } from "msw";
import { postWorkspaceRpc } from "@/lib/services/workspace/server-rpc";
import { server } from "@/test-helpers/msw-server";

const workspaceApiUrl = "https://workspace.test/services/Workspace";

beforeEach(() => {
  process.env.WORKSPACE_API_URL = workspaceApiUrl;
});

afterEach(() => {
  delete process.env.WORKSPACE_API_URL;
});

function recordCalls() {
  const calls: { headers: Headers; body: unknown }[] = [];
  server.use(
    http.post(workspaceApiUrl, async ({ request }) => {
      calls.push({ headers: request.headers, body: await request.json() });
      return HttpResponse.json({ id: 1, result: [], jsonrpc: "2.0" });
    }),
  );
  return calls;
}

describe("postWorkspaceRpc", () => {
  it("posts one JSON-RPC 2.0 call with the session token", async () => {
    const calls = recordCalls();

    const response = await postWorkspaceRpc(
      "Workspace.ls",
      [{ paths: ["/alice@bvbrc/home"] }],
      "un=alice|sig=abc",
    );

    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      id: 1,
      method: "Workspace.ls",
      params: [{ paths: ["/alice@bvbrc/home"] }],
      jsonrpc: "2.0",
    });
    expect(calls[0].headers.get("Content-Type")).toBe("application/jsonrpc+json");
    expect(calls[0].headers.get("Authorization")).toBe("un=alice|sig=abc");
  });

  it("sends no Authorization header without a token", async () => {
    const calls = recordCalls();

    await postWorkspaceRpc("Workspace.get", [{ objects: ["/a/b"] }]);

    expect(calls[0].headers.has("Authorization")).toBe(false);
  });
});
