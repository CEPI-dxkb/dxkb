import type { JobListItem } from "@/types/workspace";

/**
 * How the Jobs list orders rows it merges itself: `compareJobsBy` for the Vaxpipe runs placed into
 * BV-BRC's page, and `compareJobsAsBackend` for one status's BV-BRC rows merged with another's.
 * Import-free beyond a type, so the list route shares it.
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

/**
 * The order `enumerate_tasks_filtered` answers when the request names none: BV-BRC's
 * `SchedulerDB::enumerate_tasks_filtered` falls back to `submit_time` and `desc`.
 */
export const backendDefaultJobsSort: JobsSort = {
  field: "submit_time",
  direction: "desc",
};

/**
 * How BV-BRC orders one status's rows, for merging several statuses' pages into one. As
 * `compareJobsBy`, except for a row without the sorted time (a queued job has no start or
 * completed time): BV-BRC stores the column's default, 1970-01-01, which it answers as "", so
 * the row is the smallest value, first ascending and last descending. A merge that put it last
 * both ways would disagree with the order each status's page arrives in.
 */
export function compareJobsAsBackend(
  sort: JobsSort,
): (a: JobListItem, b: JobListItem) => number {
  const sign = sort.direction === "asc" ? 1 : -1;
  const key = (job: JobListItem): string | number | null => {
    const value = sortKey(job, sort.field);
    return value === null && isTimeField(sort.field)
      ? Number.NEGATIVE_INFINITY
      : value;
  };
  return (a, b) => {
    const keyA = key(a);
    const keyB = key(b);
    if (keyA === keyB) return 0;
    // Only a field the list cannot sort by leaves a key null, and that field ties every row.
    if (keyA === null || keyB === null) return 0;
    return (keyA < keyB ? -1 : 1) * sign;
  };
}

function isTimeField(field: string): boolean {
  return (
    field === "submit_time" || field === "start_time" || field === "completed_time"
  );
}
