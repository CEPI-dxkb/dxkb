/**
 * Server-side `WorkspaceRpcPort` for route handlers and the auth server module;
 * hits `WORKSPACE_API_URL` directly with a bearer token, since the
 * `/api/services/workspace` proxy only resolves inside a request context with
 * cookies.
 */

import { isUpstreamOutage } from "@/lib/api/query-retry";
import {
  describeUpstreamFailure,
  describeUpstreamResponse,
  fetchUpstream,
  hostOf,
  UpstreamError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { getRequiredEnv } from "@/lib/env";
import type { WorkspaceRpcPort } from "./setup";

interface JsonRpcEnvelope {
  result?: unknown;
  error?: { message?: string; code?: number };
}

/** The one server-side Workspace JSON-RPC POST; the caller reads the response. */
export function postWorkspaceRpc(
  method: string,
  params: unknown,
  token?: string,
): Promise<Response> {
  return fetchUpstream(
    getRequiredEnv("WORKSPACE_API_URL"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/jsonrpc+json",
        ...(token ? { Authorization: token } : {}),
      },
      body: JSON.stringify({ id: 1, method, params, jsonrpc: "2.0" }),
    },
    {
      service: upstreamServices.workspace,
      timeoutMs: upstreamTimeoutMs.workspace,
    },
  );
}

export function createServerWorkspaceRpc(token: string): WorkspaceRpcPort {
  return {
    async call<T>(method: string, params: unknown[]): Promise<T> {
      const response = await postWorkspaceRpc(method, params, token);

      // `fetchUpstream`'s budget also bounds the body, so a budget spent or
      // socket dropped mid-body rejects the read, which is an outage too.
      const bodyFailure = (error: unknown): never => {
        const failure = describeUpstreamFailure(
          error,
          upstreamServices.workspace,
          {
            timeoutMs: upstreamTimeoutMs.workspace,
            host: hostOf(response.url),
          },
        );
        throw failure ? new UpstreamError(failure, { cause: error }) : error;
      };

      if (!response.ok) {
        const text = await response.text().catch(bodyFailure);
        let upstreamMessage: string | null = null;
        try {
          const parsed = text ? (JSON.parse(text) as JsonRpcEnvelope) : null;
          upstreamMessage = parsed?.error?.message ?? null;
        } catch {
          // Non-JSON upstream body: logged here in full; the thrown message
          // carries only the status and a condensed summary.
          console.error("Workspace API non-JSON error body:", text);
        }
        // The Workspace's own JSON-RPC message stays a plain Error because
        // setup.ts reads it to tell a missing home from an outage; a
        // 502/503/504 is an outage whatever its body says.
        if (upstreamMessage && !isUpstreamOutage(response)) {
          throw new Error(upstreamMessage);
        }
        // A maintenance page or empty body: its status and page title, so
        // ensure-workspace answers 503 with the real cause, never the HTML.
        throw new UpstreamError(
          describeUpstreamResponse(response, text, upstreamServices.workspace, {
            host: response.url ? hostOf(response.url) : undefined,
          }),
        );
      }

      const payload = (await response
        .json()
        .catch(bodyFailure)) as JsonRpcEnvelope;
      if (payload.error) {
        throw new Error(payload.error.message ?? "Workspace API error");
      }
      return payload.result as T;
    },
  };
}
