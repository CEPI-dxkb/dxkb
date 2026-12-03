import type { JobListItem } from "@/types/workspace";
import { vaxpipeRunToJob } from "@/lib/vaxpipe/job-rows";

import { useVaxpipeRuns } from "./use-vaxpipe-runs";

/**
 * The signed-in user's Vaxpipe runs as Jobs-page rows, newest first. It is the
 * runs list's own query (same key, same polling), so the Jobs page and the runs
 * list share one request; `query` is that query, for its error and retry, and
 * `hasMore` says the list is cut short (GoWe has runs it did not read). `poll:
 * false` reads the list once, then only on `query.refetch`.
 */
export function useVaxpipeRunJobs({ poll = true }: { poll?: boolean } = {}) {
  const query = useVaxpipeRuns({ poll });
  const runs: JobListItem[] = query.data?.runs.map(vaxpipeRunToJob) ?? [];
  return { runs, hasMore: query.data?.hasMore === true, query };
}
