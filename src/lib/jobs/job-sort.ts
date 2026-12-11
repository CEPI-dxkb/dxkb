import type { JobListItem } from "@/types/workspace";

/**
 * How the Jobs list orders rows it merges itself (the Vaxpipe runs into BV-BRC's page, one status's
 * rows into another's). Import-free beyond a type, so the list route shares it.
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
