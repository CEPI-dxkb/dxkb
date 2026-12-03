import type { QueryState } from "@tanstack/react-query";

export const firstErrorPollIntervalMs = 30_000;
export const maxErrorPollIntervalMs = 300_000;

interface PolledQuery {
  state: Pick<QueryState, "status" | "errorUpdateCount">;
}

// Failed polls in a row are counted from the `errorUpdateCount` at the last success.
const errorCountAtLastSuccess = new WeakMap<PolledQuery, number>();

/**
 * Failed polls in a row for this query: 0 while it is pending or succeeding, else the errors since the last success. TanStack's own `fetchFailureCount` cannot answer this: it counts the retries inside one fetch, restarts at 0 whenever a fetch starts, and so is never above 1 on a query with `retry: false`. Call from a `refetchInterval` function, which TanStack runs on every state change, so a success is always seen.
 */
export function failedPollsInARow(query: PolledQuery): number {
  const { status, errorUpdateCount } = query.state;
  if (status === "success") {
    errorCountAtLastSuccess.set(query, errorUpdateCount);
    return 0;
  }
  if (status !== "error") return 0;
  return errorUpdateCount - (errorCountAtLastSuccess.get(query) ?? 0);
}

/** Polling interval after a failed poll, or `undefined` (use the normal interval): 30 s doubling to 5 min per failed poll in a row. Call from a `refetchInterval` function. */
export function errorBackoffPollInterval(query: PolledQuery): number | undefined {
  // Counted before the early return, so a success is recorded even when no back-off applies.
  const failedPolls = failedPollsInARow(query);
  if (query.state.status !== "error") return undefined;
  return Math.min(
    maxErrorPollIntervalMs,
    firstErrorPollIntervalMs * 2 ** Math.max(0, failedPolls - 1),
  );
}
