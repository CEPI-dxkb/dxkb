import type { JobListItem } from "@/types/workspace";

import { toLocalDateParam } from "./jobs-url-state";

/**
 * Rows for runs that are not BV-BRC jobs (GoWe runs), merged into the Jobs
 * page's list. The BV-BRC list is paged by the server and the runs are all in
 * the browser, so the page is cut from the merged list, and this module is the
 * contract for that.
 *
 * The merged list is BV-BRC's rows in the server's order with the runs (sorted
 * by `compareJobsBy`) placed between them, a run after any row it ties with.
 * A page is `limit` rows of that list from `offset`, which counts runs and
 * jobs alike. How many runs come before a merged index `s` is read from the R
 * BV-BRC rows before index `s` (R being the number of runs, see `runsBefore`),
 * so a page needs BV-BRC's rows from `offset - R` to `offset + limit`
 * (`jobsWindow`) and no other read, and two pages that meet at `s` count the
 * same runs before it, because they read the same rows.
 *
 * BV-BRC sorts on its own server, and how it orders NULL or empty times and
 * the `app` and `status` strings is not verified. `compareJobsBy` puts a row
 * without the sorted field last in both directions and compares `app` as a
 * lower-case string. Whatever the server does, every BV-BRC row is on exactly
 * one page, in the server's order, and every run is on at least one page. A
 * page holds exactly `limit` rows and each run is on one page only while the
 * server's order agrees with `compareJobsBy`; where BV-BRC returns two
 * neighbouring rows in the other order, a page near them can hold extra BV-BRC
 * rows and no run, and a run can show on two pages (never on none).
 */

export interface JobsSort {
  field: string;
  direction: "asc" | "desc";
}

type SortKey = string | number | null;

function sortKey(job: JobListItem, field: string): SortKey {
  switch (field) {
    case "submit_time":
    case "start_time":
    case "completed_time": {
      const value = job[field];
      if (!value) return null;
      const ms = Date.parse(value);
      return Number.isFinite(ms) ? ms : null;
    }
    case "app":
      return job.app.toLowerCase();
    case "status":
      return job.status;
    default:
      return null;
  }
}

/**
 * How the Jobs list orders its rows. A row without the sorted field (a run has
 * no start time) sorts last in both directions; a field the list cannot sort by
 * ties every row.
 */
export function compareJobsBy(sort: JobsSort): (a: JobListItem, b: JobListItem) => number {
  const sign = sort.direction === "asc" ? 1 : -1;
  return (a, b) => {
    const keyA = sortKey(a, sort.field);
    const keyB = sortKey(b, sort.field);
    if (keyA === keyB) return 0;
    if (keyA === null) return 1;
    if (keyB === null) return -1;
    return (keyA < keyB ? -1 : 1) * sign;
  };
}

export interface ExternalRunFilters {
  /** The service filter: "all", or a service name. */
  service: string;
  /** `YYYY-MM-DD`, inclusive: the date filter's start. */
  startTime?: string;
  /** `YYYY-MM-DD`, exclusive: the day after the date filter's end. */
  endTime?: string;
}

/** The runs the list's service and date filters let through. The status and search filters run on the merged rows. */
export function filterExternalRuns(
  runs: readonly JobListItem[],
  { service, startTime, endTime }: ExternalRunFilters,
): JobListItem[] {
  return runs.filter((run) => {
    if (service !== "all" && run.app !== service) return false;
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
 * How many runs are among the merged list's first `index` rows: the runs `k`
 * (counting from 1, in sorted order) that sort before BV-BRC row `index - k`,
 * which is the row that would follow if `k` runs and `index - k` jobs came
 * first. A row past the end of BV-BRC's list (`totalTasks`) follows every run.
 *
 * When BV-BRC's rows are in `compareJobsBy` order, that test holds for the
 * first few `k` and fails for the rest, so the count is the merge's own. When
 * they are not, the count is still the same for every page that asks, it
 * still grows by at most one per row (so no page is short of BV-BRC rows), and
 * it is 0 at the start and all the runs at the end (so every run is on some
 * page); only that it never shrinks is lost.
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
