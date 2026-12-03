import type { QueryState } from "@tanstack/react-query";

import { useApiQuery } from "@/lib/api/hooks";
import { failedPollsInARow } from "@/lib/api/poll-backoff";
import { ApiCallError } from "@/lib/api/types";
import { fetchVaxpipeRun } from "@/lib/vaxpipe/client";
import {
  isTerminalRunState,
  type VaxpipeRunSnapshot,
} from "@/lib/vaxpipe/gowe-types";
import { resultsStage } from "@/lib/vaxpipe/results-stage";

export const vaxpipeRunKey = (id: string) => ["vaxpipe", "run", id] as const;

/** A running run is read every 10 s. */
export const vaxpipePollMs = 10_000;
/** Failed polls in a row slow the rate by 10 s each, up to this. */
export const vaxpipePollMaxMs = 30_000;
/** A COMPLETED run whose files are still being copied to the workspace: each read carries GoWe's `outputs` (about 1 MB), so slower. */
export const vaxpipeDeliveryPollMs = 20_000;

interface PolledRun {
  state: Pick<
    QueryState<VaxpipeRunSnapshot>,
    "data" | "error" | "status" | "errorUpdateCount"
  >;
}

/** A 404 or 403 on the first read: the run is not there or not the user's, and asking again changes nothing. */
function isNotFoundOrForbidden(error: unknown): boolean {
  return (
    error instanceof ApiCallError && (error.status === 404 || error.status === 403)
  );
}

/**
 * How long until the run is read again, or `false` to stop. A module-level
 * function so it can read the clock (a component must not) and be tested on
 * its own. TanStack re-runs it on every state change of the query.
 *
 * The failure back-off counts failed polls in a row by `failedPollsInARow`,
 * not by `state.fetchFailureCount`: with `retry: false` the latter is 0 or 1,
 * because it restarts at 0 whenever a fetch starts.
 */
export function vaxpipeRunRefetchInterval(query: PolledRun): number | false {
  // Read first, on every call, so a success is recorded whatever is returned below.
  const failedPolls = failedPollsInARow(query);
  const { data, error } = query.state;
  // COMPLETED, but GoWe is still copying the files to the workspace.
  if (resultsStage(data?.run, Date.now()) === "delivering") {
    return vaxpipeDeliveryPollMs;
  }
  // COMPLETED, FAILED or CANCELLED, including delivered, delivery-failed and delivery-slow.
  if (isTerminalRunState(data?.run.state)) return false;
  if (!data && isNotFoundOrForbidden(error)) return false;
  return Math.min(vaxpipePollMs * (1 + failedPolls), vaxpipePollMaxMs);
}

/**
 * The run page's model, polled until the run is over. TanStack keeps `data`
 * through a failed poll, so the last good snapshot stays on screen while
 * `error` carries the failure; the next success clears it.
 */
export function useVaxpipeRun(id: string) {
  return useApiQuery<VaxpipeRunSnapshot>({
    queryKey: vaxpipeRunKey(id),
    queryFn: ({ signal }) => fetchVaxpipeRun(id, signal),
    refetchInterval: vaxpipeRunRefetchInterval,
    // A hidden tab does not poll.
    refetchIntervalInBackground: false,
    // The app default is off; a tab that comes back catches up at once.
    refetchOnWindowFocus: "always",
    staleTime: 5_000,
    // The interval is the retry. The app default retries once, and skips 502/503/504.
    retry: false,
  });
}
