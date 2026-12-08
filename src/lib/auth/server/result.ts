import {
  describeUpstreamFailure,
  type DescribeFailureOptions,
} from "@/lib/api/upstream-failure";
import type { AuthError, AuthErrorCode, Result } from "@/lib/auth/types";

export function ok<T>(data: T): Result<T> {
  return { data, error: null };
}

export function fail<T>(
  code: AuthErrorCode,
  message: string,
  status?: number,
): Result<T> {
  return { data: null, error: { code, message, status } };
}

/**
 * `service` names who did not answer; the host is not in the message because
 * the identity adapter's own log line names it. `options.timeoutMs` words a raw
 * `TimeoutError` (a body that stalled past the budget, thrown outside
 * `fetchUpstream`) as "timed out after N s"; an `UpstreamError` already carries
 * its own message and ignores it.
 */
export function networkFailure(
  cause: unknown,
  service: string,
  options: DescribeFailureOptions = {},
): AuthError {
  const failure = describeUpstreamFailure(cause, service, options);
  return {
    message:
      failure?.message ??
      `Could not reach ${service}${cause instanceof Error && cause.message ? `: ${cause.message}` : ""}.`,
    // An undici connect timeout is a timeout, like the request budget's own.
    code: failure?.code === "upstream_timeout" ? "service_unavailable" : "network",
    status: failure?.status ?? 502,
  };
}
