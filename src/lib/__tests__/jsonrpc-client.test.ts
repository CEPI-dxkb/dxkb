import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import {
  JsonRpcClient,
  JsonRpcError,
  createBvBrcClient,
} from "@/lib/jsonrpc-client";

vi.mock("@/lib/env", () => ({
  getRequiredEnv: vi.fn((key: string) => {
    if (key === "APP_SERVICE_URL") return "https://api.example.com/rpc";
    throw new Error(`Missing required environment variable: ${key}`);
  }),
}));

describe("JsonRpcClient", () => {
  beforeEach(() => {
    (JsonRpcClient as unknown as { requestId: number }).requestId = 1;
  });

  describe("constructor", () => {
    it("sets baseUrl and Content-Type header", () => {
      const client = new JsonRpcClient("https://api.example.com/rpc");
      expect(client["baseUrl"]).toBe("https://api.example.com/rpc");
      expect(client["headers"]).toEqual({
        "Content-Type": "application/json",
      });
    });

    it("includes Authorization header when authToken is provided", () => {
      const client = new JsonRpcClient(
        "https://api.example.com/rpc",
        "my-token",
      );
      expect(client["headers"]).toEqual({
        "Content-Type": "application/json",
        Authorization: "my-token",
      });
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

describe("JsonRpcError", () => {
  it("has correct name, code, and data properties", () => {
    const error = new JsonRpcError("Something went wrong", -32600, {
      detail: "extra",
    });

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(JsonRpcError);
    expect(error.name).toBe("JsonRpcError");
    expect(error.message).toBe("Something went wrong");
    expect(error.code).toBe(-32600);
    expect(error.data).toEqual({ detail: "extra" });
  });
});

describe("createBvBrcClient", () => {
  it("uses APP_SERVICE_URL env var", () => {
    const client = createBvBrcClient();
    expect(client["baseUrl"]).toBe("https://api.example.com/rpc");
  });

  it("passes authToken to the client", () => {
    const client = createBvBrcClient("test-token");
    expect(client.getAuthToken()).toBe("test-token");
  });
});
