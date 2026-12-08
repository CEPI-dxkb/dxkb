import { http, HttpResponse, type HttpHandler } from "msw";

/** One JSON-RPC call an MSW handler from `jsonRpcHandler` received. */
export interface JsonRpcCall {
  id: number | string;
  method: string;
  params: unknown[];
  /** The request headers, for the `Authorization` the client sent. */
  headers: Headers;
}

/** A JSON-RPC error answer, built by `jsonRpcError`. */
interface JsonRpcFailure {
  readonly jsonRpcFailure: true;
  readonly code: number;
  readonly message: string;
  readonly status: number;
}

/**
 * A method's answer for `jsonRpcHandler`: a plain value is the call's
 * `result`; `jsonRpcError(...)` answers a JSON-RPC error; a function receives
 * the call and returns either of those, or a whole `Response` (an outage page,
 * a non-JSON body).
 */
export type JsonRpcAnswer =
  | ((call: JsonRpcCall) => unknown)
  | string
  | number
  | boolean
  | null
  | object;

/**
 * A JSON-RPC error answer, as BV-BRC services send it: the error object
 * inside an HTTP 500 (or `status`).
 */
export function jsonRpcError(
  message: string,
  { code = -32603, status = 500 }: { code?: number; status?: number } = {},
): JsonRpcFailure {
  return { jsonRpcFailure: true, code, message, status };
}

function isFailure(value: unknown): value is JsonRpcFailure {
  return (
    typeof value === "object" &&
    value !== null &&
    "jsonRpcFailure" in value
  );
}

function toResponse(call: JsonRpcCall, answer: unknown): Response {
  if (answer instanceof Response) return answer;
  if (isFailure(answer)) {
    return HttpResponse.json(
      {
        id: call.id,
        jsonrpc: "2.0",
        error: { code: answer.code, message: answer.message },
      },
      { status: answer.status },
    );
  }
  return HttpResponse.json({ id: call.id, jsonrpc: "2.0", result: answer });
}

/**
 * An MSW handler for a JSON-RPC 2.0 endpoint (AppService, Workspace, the
 * `/api/services/*` proxies). Each method in `answers` is answered as
 * `JsonRpcAnswer` describes; any other method gets a 400 naming it, so a test
 * that calls something unexpected fails loudly. Every call is recorded in
 * `calls`, with its headers, so a test asserts what went over the wire (the
 * method, the params, the user's token) instead of what a mock received.
 *
 * ```ts
 * const { handler, calls } = jsonRpcHandler(appServiceUrl, {
 *   "AppService.query_tasks": { "18978105": task },
 * });
 * server.use(handler);
 * ```
 */
export function jsonRpcHandler(
  url: string,
  answers: Record<string, JsonRpcAnswer>,
): { handler: HttpHandler; calls: JsonRpcCall[] } {
  const calls: JsonRpcCall[] = [];
  const handler = http.post(url, async ({ request }) => {
    const body = (await request.json()) as {
      id: number | string;
      method: string;
      params?: unknown[];
    };
    const call: JsonRpcCall = {
      id: body.id,
      method: body.method,
      params: body.params ?? [],
      headers: request.headers,
    };
    calls.push(call);
    if (!Object.hasOwn(answers, body.method)) {
      return HttpResponse.json(
        { error: `unexpected JSON-RPC method ${body.method}` },
        { status: 400 },
      );
    }
    const answer = answers[body.method];
    return toResponse(
      call,
      typeof answer === "function" ? answer(call) : answer,
    );
  });
  return { handler, calls };
}
