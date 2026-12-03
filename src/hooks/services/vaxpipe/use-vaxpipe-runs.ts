import { useApiQuery } from "@/lib/api/hooks";
import { fetchVaxpipeRuns } from "@/lib/vaxpipe/client";
import {
  normalizeRunState,
  type VaxpipeRunListItem,
} from "@/lib/vaxpipe/gowe-types";

export const vaxpipeRunsKey = ["vaxpipe", "runs"] as const;

/** The list is refreshed this often while any run on it is still going. */
export const vaxpipeRunsPollMs = 30_000;

interface RunsList {
  runs: VaxpipeRunListItem[];
  hasMore: boolean;
}

function isActive(item: VaxpipeRunListItem): boolean {
  const state = normalizeRunState(item.state);
  return state === "PENDING" || state === "RUNNING";
}

/** `vaxpipeRunsPollMs` while any listed run is PENDING or RUNNING, else `false`. */
export function vaxpipeRunsRefetchInterval(query: {
  state: { data: RunsList | undefined };
}): number | false {
  return query.state.data?.runs.some(isActive) ? vaxpipeRunsPollMs : false;
}

/** The signed-in user's Vaxpipe runs, newest first; `hasMore` says the list is cut short. */
export function useVaxpipeRuns() {
  return useApiQuery<RunsList>({
    queryKey: vaxpipeRunsKey,
    queryFn: ({ signal }) => fetchVaxpipeRuns(signal),
    refetchInterval: vaxpipeRunsRefetchInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
  });
}
