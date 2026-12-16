import { useMemo } from "react";

import type { JobListItem } from "@/types/workspace";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";
import { vaxpipeRunToJob } from "@/lib/vaxpipe/job-rows";

import { useVaxpipeRuns } from "./use-vaxpipe-runs";

/**
 * Each run's row, kept as long as the run object is: a refetch keeps the objects of the runs that
 * did not change (TanStack Query's structural sharing), so their rows keep their identity and the
 * Jobs table's memoized rows skip them.
 */
const rowByRun = new WeakMap<VaxpipeRunListItem, JobListItem>();

function runRow(run: VaxpipeRunListItem): JobListItem {
  let row = rowByRun.get(run);
  if (!row) {
    row = vaxpipeRunToJob(run);
    rowByRun.set(run, row);
  }
  return row;
}

const noRuns: JobListItem[] = [];

/**
 * The signed-in user's Vaxpipe runs as Jobs-page rows, newest first, from the
 * runs list's own query (same key and polling), so the Jobs page and the runs
 * list share one request. `query` is that query, for its error and retry;
 * `hasMore` means GoWe has runs it did not read.
 */
export function useVaxpipeRunJobs({ poll = true }: { poll?: boolean } = {}) {
  const query = useVaxpipeRuns({ poll });
  const data = query.data;
  // Explicit `useMemo` keeps `runs` stable (rows are kept by `rowByRun`): Vitest does not run the React Compiler, and the polling test relies on it.
  const runs = useMemo(() => data?.runs.map(runRow) ?? noRuns, [data]);
  return { runs, hasMore: data?.hasMore === true, query };
}
