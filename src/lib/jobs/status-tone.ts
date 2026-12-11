import type { PanelTone } from "@/lib/grid/band-tones";
import {
  failedJobStatuses,
  queuedJobStatuses,
  runningJobStatuses,
  type JobStatusGroup,
} from "./status-groups";

/**
 * The tone of each Status group: the Jobs footer's chips and a job's panel band read this one map, so a
 * status cannot be warning in one and info in the other.
 */
export const jobGroupTones = {
  queued: "info",
  running: "warning",
  completed: "success",
  failed: "destructive",
} as const satisfies Record<JobStatusGroup, PanelTone>;

const statusTones = new Map<string, PanelTone>([
  ...queuedJobStatuses.map((status) => [status, jobGroupTones.queued] as const),
  ...runningJobStatuses.map(
    (status) => [status, jobGroupTones.running] as const,
  ),
  ["completed", jobGroupTones.completed],
  ...failedJobStatuses.map((status) => [status, jobGroupTones.failed] as const),
]);

/** A job's band tone from its raw backend status; cancelled, deleted and anything unlisted are neutral. */
export function jobStatusTone(status: string): PanelTone {
  return statusTones.get(status) ?? "neutral";
}
