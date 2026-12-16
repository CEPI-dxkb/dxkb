import type { JobListItem } from "@/types/workspace";

import { toLocalDateParam } from "./jobs-url-state";

/**
 * GoWe runs merged into the Jobs list: BV-BRC pages on its server and the runs are all in the
 * browser, so a page is cut from the merged list. Each BV-BRC row stays on exactly one page and each
 * run on at least one (docs/vaxpipe-gowe-submission.md → On the Jobs page).
 */

// Re-exported from the import-free `job-sort.ts`, which also holds the list route's multi-status comparator.
export { compareJobsBy, type JobsSort } from "./job-sort";

export interface ExternalRunFilters {
  /** The service filter: "all", or a service name. */
  service: string;
  /** The Status filter's backend statuses (`rawStatusesFor`); none, or empty, lets every status through. */
  statuses?: readonly string[];
  /** `YYYY-MM-DD`, inclusive: the date filter's start. */
  startTime?: string;
  /** `YYYY-MM-DD`, exclusive: the day after the date filter's end. */
  endTime?: string;
}

/**
 * The runs the list's service, status and date filters let through, as the server filters the
 * BV-BRC jobs. The search filter runs on the merged rows.
 */
export function filterExternalRuns(
  runs: readonly JobListItem[],
  { service, statuses = [], startTime, endTime }: ExternalRunFilters,
): JobListItem[] {
  return runs.filter((run) => {
    if (service !== "all" && run.app !== service) return false;
    if (statuses.length > 0 && !statuses.includes(run.status)) return false;
    if (startTime === undefined && endTime === undefined) return true;
    // A run with no date is in no date range.
    if (!run.submit_time) return false;
    const submitted = toLocalDateParam(new Date(run.submit_time));
    if (startTime !== undefined && submitted < startTime) return false;
    if (endTime !== undefined && submitted >= endTime) return false;
    return true;
  });
}

interface JobsSummary {
  taskSummary: Record<string, number>;
  appSummary: Record<string, number>;
}

/** The BV-BRC per-status counts with the runs counted in. */
export function addExternalRunStatusCounts(
  taskSummary: Readonly<Record<string, number>>,
  runs: readonly JobListItem[],
): Record<string, number> {
  const counts = { ...taskSummary };
  for (const run of runs) {
    counts[run.status] = (counts[run.status] ?? 0) + 1;
  }
  return counts;
}

/** The BV-BRC summary with the runs counted in, by status and by service. */
export function addExternalRunCounts(
  summary: JobsSummary,
  runs: readonly JobListItem[],
): JobsSummary {
  const appSummary = { ...summary.appSummary };
  for (const run of runs) {
    appSummary[run.app] = (appSummary[run.app] ?? 0) + 1;
  }
  return {
    taskSummary: addExternalRunStatusCounts(summary.taskSummary, runs),
    appSummary,
  };
}

/**
 * The first `limit` rows of the BV-BRC list's first page and the runs together, for a short "recent
 * jobs" list. A BV-BRC row sorts before a run it ties with, as on the Jobs page.
 */
export function mergeRecentJobs(
  jobs: readonly JobListItem[],
  runs: readonly JobListItem[],
  limit: number,
  compare: (a: JobListItem, b: JobListItem) => number,
): JobListItem[] {
  // `sort` is stable, so the BV-BRC rows keep the server's order among themselves and ahead of ties.
  return [...jobs, ...runs].sort(compare).slice(0, limit);
}

/**
 * The BV-BRC rows a page of the merged list is cut from: from `runCount` rows
 * before the page (no further back than the first row) to the page's end.
 */
export function jobsWindow(
  offset: number,
  limit: number,
  runCount: number,
): { offset: number; limit: number } {
  const start = Math.max(0, offset - runCount);
  return { offset: start, limit: offset + limit - start };
}

/**
 * Runs among the merged list's first `index` rows: the sorted run `k` counts when it sorts before
 * BV-BRC row `index - k` (a row past `totalTasks` follows every run). If BV-BRC's rows disagree with
 * `compare`, the count is the same for every page and grows by at most one per row.
 */
function runsBefore(
  index: number,
  window: readonly JobListItem[],
  windowStart: number,
  totalTasks: number,
  ordered: readonly JobListItem[],
  compare: (a: JobListItem, b: JobListItem) => number,
): number {
  let count = 0;
  const last = Math.min(index, ordered.length);
  for (let k = 1; k <= last; k += 1) {
    const row = index - k < totalTasks ? window[index - k - windowStart] : undefined;
    // A row the read did not return (the list shrank between reads) counts as past the end.
    if (row === undefined || compare(ordered[k - 1], row) < 0) count += 1;
  }
  return count;
}

export interface MergeExternalRunsInput {
  /** BV-BRC's rows from `windowStart`, in the server's order: at least `jobsWindow(offset, limit, runs.length)`. */
  jobs: readonly JobListItem[];
  windowStart: number;
  /** The page's first row, counted in the merged list. */
  offset: number;
  limit: number;
  /** The BV-BRC list's total. */
  totalTasks: number;
  /** The runs that passed `filterExternalRuns`, in any order. */
  runs: readonly JobListItem[];
  compare: (a: JobListItem, b: JobListItem) => number;
}

export interface MergedJobs {
  jobs: JobListItem[];
  /** The merged list's length, which the range and the page count come from: BV-BRC's total plus the runs. */
  total: number;
}

export function mergeExternalRuns(input: MergeExternalRunsInput): MergedJobs {
  const { jobs, windowStart, offset, limit, totalTasks, runs, compare } = input;
  const total = totalTasks + runs.length;
  if (offset >= total) return { jobs: [], total };
  const end = Math.min(offset + limit, total);
  const ordered = [...runs].sort(compare);
  const firstRun = runsBefore(offset, jobs, windowStart, totalTasks, ordered, compare);
  const endRun = runsBefore(end, jobs, windowStart, totalTasks, ordered, compare);
  // Out of order BV-BRC rows can make `endRun` the smaller: the page then takes no run.
  const pageRuns = ordered.slice(firstRun, Math.max(firstRun, endRun));
  const pageJobs = jobs.slice(
    offset - firstRun - windowStart,
    end - endRun - windowStart,
  );

  const merged: JobListItem[] = [];
  let jobIndex = 0;
  let runIndex = 0;
  while (jobIndex < pageJobs.length || runIndex < pageRuns.length) {
    const takeJob =
      runIndex >= pageRuns.length ||
      (jobIndex < pageJobs.length &&
        compare(pageJobs[jobIndex], pageRuns[runIndex]) <= 0);
    merged.push(takeJob ? pageJobs[jobIndex++] : pageRuns[runIndex++]);
  }
  return { jobs: merged, total };
}
