import { HttpResponse } from "msw";
import { server } from "../msw-server";
import { jsonRpcError, jsonRpcHandler } from "../jsonrpc";

const url = "https://rpc.test/service";

async function call(method: string, params: unknown[] = [], token?: string) {
  const response = await fetch(url, {
    method: "POST",
    headers: token ? { Authorization: token } : {},
    body: JSON.stringify({ id: 7, jsonrpc: "2.0", method, params }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

describe("jsonRpcHandler", () => {
  it("answers a method's result and records the call with its headers", async () => {
    const { handler, calls } = jsonRpcHandler(url, { "Svc.get": { id: 1 } });
    server.use(handler);

    await expect(call("Svc.get", ["a"], "un=alice|sig=1")).resolves.toEqual({
      status: 200,
      body: { id: 7, jsonrpc: "2.0", result: { id: 1 } },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual(
      expect.objectContaining({ id: 7, method: "Svc.get", params: ["a"] }),
    );
    expect(calls[0]?.headers.get("Authorization")).toBe("un=alice|sig=1");
  });

  it("answers a JSON-RPC error inside HTTP 500 by default", async () => {
    const { handler } = jsonRpcHandler(url, {
      "Svc.get": jsonRpcError("_ERROR_Object not found!_"),
    });
    server.use(handler);

    await expect(call("Svc.get")).resolves.toEqual({
      status: 500,
      body: {
        id: 7,
        jsonrpc: "2.0",
        error: { code: -32603, message: "_ERROR_Object not found!_" },
      },
    });
  });

  it("lets a function answer from the call, including a whole Response", async () => {
    const { handler } = jsonRpcHandler(url, {
      "Svc.echo": (rpc) => rpc.params[0],
      "Svc.down": () => HttpResponse.json({ error: "maintenance" }, { status: 503 }),
    });
    server.use(handler);

    await expect(call("Svc.echo", ["x"])).resolves.toEqual(
      expect.objectContaining({ body: expect.objectContaining({ result: "x" }) as unknown }),
    );
    await expect(call("Svc.down")).resolves.toEqual({
      status: 503,
      body: { error: "maintenance" },
    });
  });

  it("refuses a method it was not given, naming it", async () => {
    const { handler, calls } = jsonRpcHandler(url, {});
    server.use(handler);

    await expect(call("Svc.other")).resolves.toEqual({
      status: 400,
      body: { error: "unexpected JSON-RPC method Svc.other" },
    });
    expect(calls.map((rpc) => rpc.method)).toEqual(["Svc.other"]);
  });
});
