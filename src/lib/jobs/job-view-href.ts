import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "./constants";
import { getJobResultHref, jobPageHref } from "./formatting";
import { hasJobResultView } from "./result-views";

/**
 * Where the Jobs list's VIEW, double-click and Enter open a job: the job page while it is active (status and live
 * logs) or when its app has a result view there, otherwise its output folder. `undefined` for a deleted job, or a
 * finished one that records no output location.
 *
 * Kept out of `formatting.ts`, which the navbar's job pill imports on every route, so the result-view registry
 * stays out of that bundle.
 */
export function getJobViewHref(job: JobListItem): string | undefined {
  if (job.status === "deleted") return undefined;
  if (activeJobStatuses.includes(job.status) || hasJobResultView(job.app)) {
    return jobPageHref(job.id);
  }
  return getJobResultHref(job);
}
