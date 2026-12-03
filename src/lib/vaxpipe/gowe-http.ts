import "server-only";

import { bvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import {
  describeUpstreamResponse,
  fetchUpstream,
  hostOf,
  upstreamServices,
  upstreamTimeoutMs,
  UpstreamError,
} from "@/lib/api/upstream-failure";

import { goweNotConfiguredText } from "./gowe-types";

export type GoweMethod = "GET" | "POST" | "PUT";

export interface GoweResult {
  data: unknown;
  pagination: unknown;
}

export function property(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

export function goweFailure(message: string, status = 502): UpstreamError {
  return new UpstreamError({
    status,
    code: "upstream_error",
    message: `${upstreamServices.gowe.charAt(0).toUpperCase()}${upstreamServices.gowe.slice(1)} ${message}`,
  });
}

/**
 * GoWe answers `{error: {code, message}}`; the gateway in front of it answers
 * `{error: "<text>", hint}` with the actionable part in `hint`.
 */
function envelopeError(envelope: unknown): string | null {
  const error = property(envelope, "error");
  if (!error) return null;
  const message =
    typeof error === "string" ? error : property(error, "message");
  const hint = property(envelope, "hint");
  return (
    [message, hint]
      .filter((part): part is string => typeof part === "string" && part !== "")
      .join(" ") || "reported an error"
  );
}

/**
 * A non-2xx answer as the failure the route replies with: 5xx is "unavailable",
 * a 4xx keeps its status and the server's own words (a Cloudflare page is
 * reduced to its title), plus the gateway's `hint` when it sent one.
 */
function rejection(response: Response, text: string): UpstreamError {
  const failure = describeUpstreamResponse(response, text, upstreamServices.gowe, {
    host: response.url ? hostOf(response.url) : undefined,
  });
  let hint: unknown;
  try {
    hint = property(JSON.parse(text), "hint");
  } catch {
    // Not JSON: nothing to add.
  }
  return new UpstreamError(
    typeof hint === "string" && hint !== ""
      ? { ...failure, message: `${failure.message} ${hint}` }
      : failure,
  );
}

/**
 * One GoWe call with the session's BV-BRC token; returns the envelope's `data` and `pagination`.
 * `path` may carry a query string (`/submissions/sub_x/timing?include_children=true`); `signal`
 * aborts the call (a caller's own abort rethrows as it is, not as an `UpstreamError`).
 */
export async function goweCall(
  token: string,
  path: string,
  init: { method?: GoweMethod; body?: unknown; signal?: AbortSignal } = {},
): Promise<GoweResult> {
  const configured = process.env.GOWE_API_URL?.trim();
  if (!configured) {
    // Not a generic 500: the route hides the message of an unknown error, and
    // this one is the operator's to fix (it names the variable, not its value).
    throw goweFailure(
      `${goweNotConfiguredText}: set GOWE_API_URL on this server to its base URL.`,
      503,
    );
  }
  const protocol = URL.parse(configured)?.protocol;
  if (protocol !== "http:" && protocol !== "https:") {
    // A pasted `GOWE_API_URL=https://...` value reaches here, and so does a
    // scheme-less `host:8080/api/v1` (it parses, with `host:` as its scheme, and
    // fetch would fail with "unknown scheme"): say what is wrong without
    // echoing the value.
    throw goweFailure(
      "is misconfigured: GOWE_API_URL must be an absolute http(s) URL, such as https://host/api/v1.",
      503,
    );
  }
  const baseUrl = configured.replace(/\/+$/, "");
  const response = await fetchUpstream(
    `${baseUrl}${path}`,
    {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        // GoWe takes the raw token, not `Bearer <token>`.
        Authorization: token,
        "User-Agent": bvbrcServerUserAgent,
        ...(init.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init.signal ? { signal: init.signal } : {}),
    },
    { service: upstreamServices.gowe, timeoutMs: upstreamTimeoutMs.gowe },
  );

  const text = await response.text();
  if (!response.ok) throw rejection(response, text);

  let envelope: unknown;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw goweFailure(
      `answered with something that is not JSON (HTTP ${String(response.status)}).`,
    );
  }
  const failure = envelopeError(envelope);
  if (failure) throw goweFailure(`reported an error: ${failure}`);
  if (typeof envelope !== "object" || envelope === null || !("data" in envelope)) {
    throw goweFailure("answered without a `data` field.");
  }
  return {
    data: envelope.data,
    pagination: property(envelope, "pagination"),
  };
}
