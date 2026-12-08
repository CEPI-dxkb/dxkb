import { http, HttpResponse } from "msw";

import {
  json,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";

import { POST } from "../route";

const workspaceApiUrl = "https://workspace.test/services/Workspace";
const aliceToken = "un=alice@bvbrc|tokenid=1|sig=abc";

beforeEach(() => {
  process.env.WORKSPACE_API_URL = workspaceApiUrl;
  setTestSession({ token: aliceToken, userId: "alice", realm: "bvbrc" });
});

afterEach(() => {
  delete process.env.WORKSPACE_API_URL;
});

function proxyRequest(body: unknown) {
  return mockNextRequest({
    method: "POST",
    url: "http://localhost:3019/api/services/workspace",
    body,
  });
}

/** Records what reaches the Workspace and answers with `reply`. */
function workspaceAnswers(reply: () => Response) {
  const received: Request[] = [];
  server.use(
    http.post(workspaceApiUrl, ({ request }) => {
      received.push(request.clone());
      return reply();
    }),
  );
  return received;
}

// Upstream outages are covered in api/workspace/__tests__/upstream-failures.test.ts.
describe("POST /api/services/workspace", () => {
  it("sends the signed-in user's own token with the JSON-RPC call", async () => {
    const listing = [[["/alice@bvbrc/home/reads.fq", "reads"]]];
    const received = workspaceAnswers(() =>
      HttpResponse.json({ id: 1, result: listing, jsonrpc: "2.0" }),
    );

    const response = await POST(
      proxyRequest({
        method: "Workspace.ls",
        params: [{ paths: ["/alice@bvbrc/home"] }],
      }),
      {},
    );

    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({
      id: 1,
      result: listing,
      jsonrpc: "2.0",
    });
    expect(received).toHaveLength(1);
    expect(received[0].headers.get("Authorization")).toBe(aliceToken);
    expect(await received[0].json()).toEqual({
      id: 1,
      method: "Workspace.ls",
      params: [{ paths: ["/alice@bvbrc/home"] }],
      jsonrpc: "2.0",
    });
  });

  it("refuses a call without a method before reaching the Workspace", async () => {
    const received = workspaceAnswers(() => HttpResponse.json({}));

    const response = await POST(proxyRequest({ params: [] }), {});

    expect(response.status).toBe(400);
    expect(await json(response)).toEqual({ error: "method is required" });
    expect(received).toHaveLength(0);
  });

  it.each([
    "/alice@bvbrc/home/.preferences",
    "/alice@bvbrc/home/.preferences/favorites.json",
  ])(
    "answers a missing %s with an empty result, as a first visit has none",
    async (path) => {
      workspaceAnswers(() => new HttpResponse("Not found", { status: 404 }));

      const response = await POST(
        proxyRequest({ method: "Workspace.get", params: [{ objects: [path] }] }),
        {},
      );

      expect(response.status).toBe(200);
      expect(await json(response)).toEqual({
        id: 1,
        result: [],
        jsonrpc: "2.0",
      });
    },
  );

  it("keeps a 404 for anything else a user asks for", async () => {
    workspaceAnswers(() => new HttpResponse("Not found", { status: 404 }));

    const response = await POST(
      proxyRequest({
        method: "Workspace.get",
        params: [{ objects: ["/alice@bvbrc/home/reads.fq"] }],
      }),
      {},
    );

    expect(response.status).toBe(404);
    expect(await json(response)).toEqual({
      error:
        "The BV-BRC workspace service rejected the request (HTTP 404 Not Found: Not found).",
    });
  });
});
