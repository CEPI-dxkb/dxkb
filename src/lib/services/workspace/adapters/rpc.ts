/**
 * Low-level JSON-RPC transport for the HTTP workspace adapter: envelope, HTTP
 * errors, and unwrapping `{ result, error }`.
 */

import { isGatewayTimeoutStatus } from "@/lib/api/upstream-failure";
import { errorMessageOf, isRecord } from "@/lib/utils";

import { WorkspaceApiError } from "../domain";

export interface RpcOptions {
  baseUrl?: string;
  silent?: boolean;
}

export interface RpcRequestInit extends RpcOptions {
  method: string;
  params: unknown[];
  /**
   * Some write-only Workspace methods may return an envelope without `result`.
   */
  allowMissingResult?: boolean;
  signal?: AbortSignal;
}

function getErrorMessage(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return null;
}

/** For a body that names no error: a proxy or gateway in front of our route answered. */
function statusMessage(status: number): string {
  if (isGatewayTimeoutStatus(status)) {
    return `The BV-BRC workspace service did not respond (HTTP ${String(status)}).`;
  }
  if (status === 502 || status === 503) {
    return `The BV-BRC workspace service is unavailable (HTTP ${String(status)}).`;
  }
  return `HTTP error! status: ${String(status)}`;
}

/**
 * Sends a JSON-RPC POST and returns `result`; throws `WorkspaceApiError` for
 * HTTP or RPC errors.
 */
export async function rpc<T = unknown>({
  method,
  params,
  baseUrl = "/api/services/workspace",
  silent = false,
  allowMissingResult = false,
  signal,
}: RpcRequestInit): Promise<T> {
  try {
    const response = await fetch(baseUrl, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: 1, method, params, jsonrpc: "2.0" }),
      signal,
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { error?: unknown; apiResponse?: unknown };
      const errorValue = errorData.error;
      const apiResponse =
        errorData.apiResponse ??
        errorValue ??
        errorData;
      const message =
        getErrorMessage(apiResponse) ||
        getErrorMessage(errorValue) ||
        statusMessage(response.status);
      throw new WorkspaceApiError(message, method, apiResponse, response.status);
    }

    const rawPayload: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });

    if (!isRecord(rawPayload)) {
      throw new WorkspaceApiError(
        "Malformed JSON-RPC response: expected an object",
        method,
        rawPayload,
      );
    }

    const payload = rawPayload as { result?: unknown; error?: unknown };

    if (payload.error) {
      throw new WorkspaceApiError(
        getErrorMessage(payload.error) ?? "API error",
        method,
        payload.error,
      );
    }

    if (!("result" in payload)) {
      if (allowMissingResult) return null as T;
      throw new WorkspaceApiError(
        "Malformed JSON-RPC response: missing `result` and `error`",
        method,
        payload,
      );
    }

    return payload.result as T;
  } catch (error) {
    const log = !silent && !signal?.aborted;
    if (error instanceof WorkspaceApiError) {
      if (log) console.error(`Failed to call ${method}:`, error);
      throw error;
    }
    const apiError = new WorkspaceApiError(
      errorMessageOf(error),
      method,
      undefined,
    );
    if (log) console.error(`Failed to call ${method}:`, apiError);
    throw apiError;
  }
}
