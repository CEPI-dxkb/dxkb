import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";
import {
  JsonRpcClient,
  JsonRpcError,
  createBvBrcClient,
} from "@/lib/jsonrpc-client";

describe("JsonRpcClient", () => {
  beforeEach(() => {
    (JsonRpcClient as unknown as { requestId: number }).requestId = 1;
  });

  describe("constructor", () => {
    it("posts JSON to its base URL, with no Authorization header without a token", async () => {
      // The handler answers only this URL; a request anywhere else fails MSW's strict mode.
      const { handler, calls } = jsonRpcHandler("https://api.example.com/rpc", {
        TestMethod: "ok",
      });
      server.use(handler);

      await new JsonRpcClient("https://api.example.com/rpc").call("TestMethod");

      expect(calls).toHaveLength(1);
      expect(calls[0]?.headers.get("Content-Type")).toBe("application/json");
      expect(calls[0]?.headers.has("Authorization")).toBe(false);
    });

    it("sends the token as the Authorization header when authToken is provided", async () => {
      const { handler, calls } = jsonRpcHandler("https://api.example.com/rpc", {
        TestMethod: "ok",
      });
      server.use(handler);

      await new JsonRpcClient("https://api.example.com/rpc", "my-token").call(
        "TestMethod",
      );

      expect(calls.map((call) => call.headers.get("Authorization"))).toEqual([
        "my-token",
      ]);
    });
  });

  describe("call", () => {
    it("sends POST with correct JSON-RPC 2.0 format", async () => {
      let capturedBody: unknown;

      server.use(
        http.post("https://api.example.com/rpc", async ({ request }) => {
          capturedBody = await request.json();
          return HttpResponse.json({
            id: 1,
            jsonrpc: "2.0",
            result: "ok",
          });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");
      await client.call("TestMethod", ["arg1", "arg2"]);

      expect(capturedBody).toEqual({
        id: 1,
        method: "TestMethod",
        params: ["arg1", "arg2"],
        jsonrpc: "2.0",
      });
    });

    it("returns result on success", async () => {
      server.use(
        http.post("https://api.example.com/rpc", () => {
          return HttpResponse.json({
            id: 1,
            jsonrpc: "2.0",
            result: { foo: "bar" },
          });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");
      const result = await client.call("TestMethod");

      expect(result).toEqual({ foo: "bar" });
    });

    it("throws JsonRpcError on JSON-RPC error response", async () => {
      server.use(
        http.post("https://api.example.com/rpc", () => {
          return HttpResponse.json({
            id: 1,
            jsonrpc: "2.0",
            error: {
              code: -32601,
              message: "Method not found",
              data: { detail: "unknown method" },
            },
          });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");

      await expect(client.call("BadMethod")).rejects.toThrow(JsonRpcError);
      await expect(client.call("BadMethod")).rejects.toMatchObject({
        message: "Method not found",
        code: -32601,
        data: { detail: "unknown method" },
      });
    });

    it("describes an HTTP error with no JSON-RPC body by its status", async () => {
      server.use(
        http.post("https://api.example.com/rpc", () => {
          return new HttpResponse(null, { status: 500 });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");

      await expect(client.call("TestMethod")).rejects.toMatchObject({
        name: "UpstreamError",
        status: 502,
        message:
          "The JSON-RPC service is unavailable (HTTP 500 Internal Server Error).",
      });
    });

    it("throws Error when response has no result or error", async () => {
      server.use(
        http.post("https://api.example.com/rpc", () => {
          return HttpResponse.json({
            id: 1,
            jsonrpc: "2.0",
          });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");

      await expect(client.call("TestMethod")).rejects.toThrow(
        "JSON-RPC call failed: No result or error in JSON-RPC response",
      );
    });

    it("uses default empty params when none provided", async () => {
      let capturedBody: unknown;

      server.use(
        http.post("https://api.example.com/rpc", async ({ request }) => {
          capturedBody = await request.json();
          return HttpResponse.json({
            id: 1,
            jsonrpc: "2.0",
            result: "ok",
          });
        }),
      );

      const client = new JsonRpcClient("https://api.example.com/rpc");
      await client.call("TestMethod");

      expect((capturedBody as Record<string, unknown>).params).toEqual([]);
    });

    it("does not log the Authorization token or the params", async () => {
      server.use(
        http.post("https://api.example.com/rpc", () =>
          HttpResponse.json({ id: 1, jsonrpc: "2.0", result: "ok" }),
        ),
      );
      const consoleSpies = (["log", "info", "debug", "warn", "error"] as const).map(
        (level) => vi.spyOn(console, level).mockImplementation(() => undefined),
      );

      try {
        const client = new JsonRpcClient(
          "https://api.example.com/rpc",
          "un=user@bvbrc|tokenid=secret|sig=abc",
        );
        await client.call("AppService.start_app2", [{ password: "job-input" }]);

        const logged = JSON.stringify(consoleSpies.flatMap((spy) => spy.mock.calls));
        expect(logged).not.toContain("tokenid=secret");
        expect(logged).not.toContain("job-input");
      } finally {
        consoleSpies.forEach((spy) => {
          spy.mockRestore();
        });
      }
    });
  });

  describe("getAuthToken", () => {
    it("returns current auth token", () => {
      const client = new JsonRpcClient(
        "https://api.example.com/rpc",
        "my-token",
      );
      expect(client.getAuthToken()).toBe("my-token");
    });

    it("returns undefined when no auth token set", () => {
      const client = new JsonRpcClient("https://api.example.com/rpc");
      expect(client.getAuthToken()).toBeUndefined();
    });
  });
});

describe("createBvBrcClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("calls APP_SERVICE_URL with the given token as the Authorization header", async () => {
    vi.stubEnv("APP_SERVICE_URL", "https://app.example.test/services/app_service");
    const { handler, calls } = jsonRpcHandler(
      "https://app.example.test/services/app_service",
      { "AppService.query_tasks": [{}] },
    );
    server.use(handler);

    await createBvBrcClient("test-token").call("AppService.query_tasks", [[]]);

    expect(calls.map((call) => call.headers.get("Authorization"))).toEqual([
      "test-token",
    ]);
  });
});
