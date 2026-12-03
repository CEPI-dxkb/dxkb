import type { JobListItem } from "@/types/workspace";

import { toLocalDateParam } from "./jobs-url-state";

/**
 * Rows for runs that are not BV-BRC jobs (GoWe runs), merged into the Jobs
 * page's list. The BV-BRC list is paged by the server, so the rows are placed
 * by where they sort, page by page, and this module is the contract for that.
 *
 * Every row sorts after the BV-BRC row it ties with. Each BV-BRC page owns the
 * runs that sort from its first row up to the next page's first row, the first
 * page also the runs before its first row, and the last page the runs after its
 * last row: a run is on exactly one page, even when it falls in the gap between
 * two pages. The next page's first row is not on this page, so a page that has
 * runs after its last row needs it (`needsNext`) and holds those runs back until
 * the caller has it.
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

export interface MergeExternalRunsInput {
  /** The BV-BRC page, in the server's order. */
  jobs: readonly JobListItem[];
  offset: number;
  limit: number;
  /** The BV-BRC list's total, which the page count comes from. */
  totalTasks: number;
  /** The runs that passed `filterExternalRuns`, in any order. */
  runs: readonly JobListItem[];
  compare: (a: JobListItem, b: JobListItem) => number;
  /** The BV-BRC row after this page: `null` when there is none, `undefined` while it is not known. */
  next?: JobListItem | null;
}

export interface MergedJobs {
  jobs: JobListItem[];
  /** Rows that come before this page's first row on earlier pages, for the "Showing a–b" range. */
  rowsBefore: number;
  /** The total the range names: BV-BRC's plus the runs. */
  total: number;
  /** The total the page count comes from: BV-BRC's, or the runs' own when BV-BRC has no row. */
  pageTotal: number;
  /** Some run sits after this page's last row, so where it belongs needs the next page's first row. */
  needsNext: boolean;
}

export function mergeExternalRuns(input: MergeExternalRunsInput): MergedJobs {
  const { jobs, offset, limit, totalTasks, runs, compare, next } = input;
  const passthrough: MergedJobs = {
    jobs: [...jobs],
    rowsBefore: 0,
    total: totalTasks,
    pageTotal: totalTasks,
    needsNext: false,
  };
  if (runs.length === 0) return passthrough;

  const ordered = [...runs].sort(compare);
  // BV-BRC has no row for these filters (the service filter names a run-only service, or the
  // account has no jobs): the runs are the list and are paged here.
  if (totalTasks === 0) {
    return {
      jobs: ordered.slice(offset, offset + limit),
      rowsBefore: 0,
      total: ordered.length,
      pageTotal: ordered.length,
      needsNext: false,
    };
  }
  const total = totalTasks + ordered.length;
  // A page past the end of BV-BRC's list has no row to place a run against.
  if (jobs.length === 0) return { ...passthrough, total };

  const first = jobs[0];
  const last = jobs[jobs.length - 1];
  const isFirstPage = offset === 0;
  const hasNextPage = offset + jobs.length < totalTasks;
  const sortsBefore = (run: JobListItem, row: JobListItem) =>
    compare(run, row) < 0;

  const afterFirst = (run: JobListItem) =>
    isFirstPage || !sortsBefore(run, first);
  let beforeEnd: (run: JobListItem) => boolean;
  let needsNext = false;
  if (!hasNextPage || next === null) {
    beforeEnd = () => true;
  } else if (next !== undefined) {
    beforeEnd = (run) => sortsBefore(run, next);
  } else {
    beforeEnd = (run) => sortsBefore(run, last);
    needsNext = ordered.some((run) => afterFirst(run) && !beforeEnd(run));
  }

  const owned = ordered.filter((run) => afterFirst(run) && beforeEnd(run));
  const merged: JobListItem[] = [];
  let jobIndex = 0;
  let runIndex = 0;
  while (jobIndex < jobs.length || runIndex < owned.length) {
    const takeJob =
      runIndex >= owned.length ||
      (jobIndex < jobs.length && compare(jobs[jobIndex], owned[runIndex]) <= 0);
    merged.push(takeJob ? jobs[jobIndex++] : owned[runIndex++]);
  }
  return {
    jobs: merged,
    rowsBefore: isFirstPage
      ? 0
      : ordered.filter((run) => sortsBefore(run, first)).length,
    total,
    pageTotal: totalTasks,
    needsNext,
  };
}
