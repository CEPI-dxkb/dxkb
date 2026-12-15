import { activeJobStatuses } from "@/lib/jobs/constants";
import { getOutputFile } from "@/lib/jobs/formatting";
import { formatInteger } from "@/lib/number-format";
import type { JobListItem } from "@/types/workspace";

/**
 * The jobs a Kill dialog asked about, checked again when Kill is pressed against the rows read
 * since it opened (`latest`: the list's rows and the Vaxpipe runs). A job a later read shows as
 * stopped is left out, with the status it stopped at, since its kill would only be refused; a job
 * no read shows any more is kept, and the service still refuses one that stopped unseen.
 */
export function recheckKillJobs(
  asked: readonly JobListItem[],
  latest: readonly JobListItem[],
): { active: JobListItem[]; stopped: JobListItem[] } {
  const latestById = new Map(latest.map((job) => [job.id, job]));
  const active: JobListItem[] = [];
  const stopped: JobListItem[] = [];
  for (const job of asked) {
    const now = latestById.get(job.id);
    if (now === undefined || activeJobStatuses.includes(now.status)) {
      active.push(job);
    } else {
      stopped.push(now);
    }
  }
  return { active, stopped };
}

function jobName(job: JobListItem): string {
  return getOutputFile(job) || `Job ${job.id}`;
}

/** Why the dialog asks again about fewer jobs: the ones that stopped while it was open. */
export function stoppedJobsNote(stopped: readonly JobListItem[]): string {
  return stopped.length === 1
    ? `${jobName(stopped[0])} has already stopped, so it is left out.`
    : `${formatInteger(stopped.length)} of the selected jobs have already stopped, so they are left out.`;
}

/** Every job the dialog asked about stopped while it was open: nothing is sent. */
export function nothingToKillText(stopped: readonly JobListItem[]): string {
  return stopped.length === 1
    ? `${jobName(stopped[0])} has already stopped, so nothing was killed.`
    : `These ${formatInteger(stopped.length)} jobs have already stopped, so nothing was killed.`;
}
