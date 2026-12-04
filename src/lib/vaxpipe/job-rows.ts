import type { JobListItem, JobStatus } from "@/types/workspace";

import { vaxpipeRunHref } from "./client";
import {
  normalizeRunState,
  type VaxpipeRunListItem,
  type VaxpipeRunState,
} from "./gowe-types";

/** What the Jobs page calls a Vaxpipe run's service: the key of `serviceNames` and of the summary's per-service counts. */
export const vaxpipeJobApp = "Vaxpipe";

const jobStatusByRunState: Record<VaxpipeRunState, JobStatus> = {
  PENDING: "pending",
  RUNNING: "running",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
};

/**
 * The BV-BRC job status for a GoWe run state. A state this app does not know
 * is `error`: the Jobs page has no "unknown" status, and calling it pending or
 * running would offer a Kill that GoWe refuses (only PENDING and RUNNING runs
 * can be cancelled). The run page names the state GoWe really sent.
 */
export function jobStatusOfRunState(state: unknown): JobStatus {
  const known = normalizeRunState(state);
  return known === null ? "error" : jobStatusByRunState[known];
}

/**
 * A runs-list row as a Jobs-page row. GoWe's list has no start time, output
 * folder or parameters, so a row has none: the Jobs page's Show and Rerun need
 * them and are hidden for `externalRun` rows. Its Output Name column shows the
 * name the user gave the output, which is the last segment of the run's
 * `output_destination` when the list carries it, else the run's sample.
 */
export function vaxpipeRunToJob(run: VaxpipeRunListItem): JobListItem {
  const outputName = run.outputName ?? run.sample;
  return {
    id: run.id,
    app: vaxpipeJobApp,
    status: jobStatusOfRunState(run.state),
    submit_time: run.createdAt ?? "",
    ...(run.completedAt === null ? {} : { completed_time: run.completedAt }),
    // GoWe names the owner `submitted_by` and the list keeps only the user's own runs.
    owner: "",
    parameters: {},
    ...(outputName === null ? {} : { output_file: outputName }),
    externalRun: { href: vaxpipeRunHref(run.id) },
  };
}
