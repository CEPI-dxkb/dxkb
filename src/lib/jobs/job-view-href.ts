import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "./constants";
import { getJobResultHref, jobPageHref } from "./formatting";
import { hasJobResultView } from "./result-views";

/**
 * Where the Jobs list opens a job: the job page while it is active or when its app has a result
 * view, else its output folder. Kept out of `formatting.ts`, which the navbar job pill loads on
 * every route, so the registry stays out of that bundle.
 */
export function getJobViewHref(job: JobListItem): string | undefined {
  if (job.status === "deleted") return undefined;
  if (activeJobStatuses.includes(job.status) || hasJobResultView(job.app)) {
    return jobPageHref(job.id);
  }
  return getJobResultHref(job);
}
