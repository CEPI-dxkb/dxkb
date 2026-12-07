import { isGatewayTimeoutStatus } from "@/lib/api/upstream-failure";

/** Statuses a route, or a proxy in front of it, answers when an upstream is down (a 504 or Cloudflare's 524 included); retrying one at once only doubles the wait. */
function isUpstreamOutageStatus(status: number): boolean {
  return status === 502 || status === 503 || isGatewayTimeoutStatus(status);
}

/** Whether a query error is an upstream outage, read from the `status` every client error type carries. */
export function isUpstreamOutage(error: unknown): boolean {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? error.status
      : undefined;
  return typeof status === "number" && isUpstreamOutageStatus(status);
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < 1 && !isUpstreamOutage(error);
}
