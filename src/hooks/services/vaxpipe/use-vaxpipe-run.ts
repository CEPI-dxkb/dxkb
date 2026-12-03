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
/** Failed delivery polls in a row slow that rate by 20 s each, up to this. */
export const vaxpipeDeliveryPollMaxMs = 60_000;

interface PolledRun {
  state: Pick<
    QueryState<VaxpipeRunSnapshot>,
    "data" | "error" | "status" | "errorUpdateCount"
  >;
}

/**
 * Asking again changes nothing for these: a 404 (no such run), a 403 (not the
 * user's) and a 400 (the route refuses a malformed id). The page shows all three
 * as "Run not found", and a first read that answers one stops polling.
 */
export function isRunNotFoundError(error: unknown): boolean {
  return (
    error instanceof ApiCallError &&
    (error.status === 404 || error.status === 403 || error.status === 400)
  );
}

/** The read rate while nothing has failed, and the ceiling its back-off reaches. */
interface PollRate {
  baseMs: number;
  maxMs: number;
}

/**
 * How often the run is read while its reads succeed, or `false` when nothing
 * more is expected from it. Reads the clock, so it stays at module level (a
 * component must not).
 */
function pollRateOf(state: PolledRun["state"]): PollRate | false {
  const { data, error } = state;
  // COMPLETED, but GoWe is still copying the files to the workspace.
  if (resultsStage(data?.run, Date.now()) === "delivering") {
    return { baseMs: vaxpipeDeliveryPollMs, maxMs: vaxpipeDeliveryPollMaxMs };
  }
  // COMPLETED, FAILED or CANCELLED, including delivered, delivery-failed and delivery-slow.
  if (isTerminalRunState(data?.run.state)) return false;
  if (!data && isRunNotFoundError(error)) return false;
  return { baseMs: vaxpipePollMs, maxMs: vaxpipePollMaxMs };
}

/**
 * How long until the run is read again, or `false` to stop. A module-level
 * function so it can read the clock (a component must not) and be tested on
 * its own. TanStack re-runs it on every state change of the query.
 *
 * The failure back-off counts failed polls in a row by `failedPollsInARow`,
 * not by `state.fetchFailureCount`: with `retry: false` the latter is 0 or 1,
 * because it restarts at 0 whenever a fetch starts. It adds one base interval
 * per failed poll, so the delivery poll backs off from 20 s too, up to 60 s.
 */
export function vaxpipeRunRefetchInterval(query: PolledRun): number | false {
  // Read first, on every call, so a success is recorded whatever is returned below.
  const failedPolls = failedPollsInARow(query);
  const rate = pollRateOf(query.state);
  if (rate === false) return false;
  return Math.min(rate.baseMs * (1 + failedPolls), rate.maxMs);
}

/**
 * Whether a tab that comes back is read at once: only a run that is still
 * being read on the interval. A finished run is final, and each read carries
 * GoWe's roughly 1 MB of `outputs`, so a window focus does not re-read it
 * (the page's Refresh does, once its delivery window is over).
 */
export function vaxpipeRunRefetchOnFocus(
  query: Pick<PolledRun, "state">,
): "always" | false {
  return pollRateOf(query.state) === false ? false : "always";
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
    // The app default is off; a tab that comes back catches up at once, unless the run is over.
    refetchOnWindowFocus: vaxpipeRunRefetchOnFocus,
    staleTime: 5_000,
    // The interval is the retry. The app default retries once, and skips 502/503/504.
    retry: false,
  });
}
