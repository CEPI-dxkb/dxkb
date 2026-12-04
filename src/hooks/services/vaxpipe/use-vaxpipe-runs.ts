import { useApiQuery } from "@/lib/api/hooks";
import { fetchVaxpipeRuns, vaxpipeRunsKey } from "@/lib/vaxpipe/client";
import {
  isActiveRunState,
  type VaxpipeRunListItem,
} from "@/lib/vaxpipe/gowe-types";

export { vaxpipeRunsKey };

/** The list is refreshed this often while any run on it is still going. */
export const vaxpipeRunsPollMs = 30_000;

interface RunsList {
  runs: VaxpipeRunListItem[];
  hasMore: boolean;
}

/** `vaxpipeRunsPollMs` while any listed run is PENDING or RUNNING, else `false`. */
export function vaxpipeRunsRefetchInterval(query: {
  state: { data: RunsList | undefined };
}): number | false {
  return query.state.data?.runs.some((run) => isActiveRunState(run.state))
    ? vaxpipeRunsPollMs
    : false;
}

/**
 * Whether a tab that comes back re-reads the list at once: always while a run
 * is going, else only once the list is stale. A read is up to five GoWe pages,
 * so an idle list does not re-read on every focus. It is not `false` either:
 * the list has stopped polling then, and focus is the only way it learns of a
 * run started elsewhere.
 */
export function vaxpipeRunsRefetchOnFocus(query: {
  state: { data: RunsList | undefined };
}): true | "always" {
  return vaxpipeRunsRefetchInterval(query) === false ? true : "always";
}

interface UseVaxpipeRunsOptions {
  /** `false` reads the list once, then only on demand (`refetch`). */
  poll?: boolean;
}

/** The signed-in user's Vaxpipe runs, newest first; `hasMore` says the list is cut short. */
export function useVaxpipeRuns({ poll = true }: UseVaxpipeRunsOptions = {}) {
  return useApiQuery<RunsList>({
    queryKey: vaxpipeRunsKey,
    queryFn: ({ signal }) => fetchVaxpipeRuns(signal),
    refetchInterval: poll ? vaxpipeRunsRefetchInterval : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: poll ? vaxpipeRunsRefetchOnFocus : false,
  });
}
