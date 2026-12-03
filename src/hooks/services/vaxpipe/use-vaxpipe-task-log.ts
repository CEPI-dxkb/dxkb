import { useApiQuery } from "@/lib/api/hooks";
import { fetchVaxpipeTaskLog } from "@/lib/vaxpipe/client";
import type { VaxpipeTaskLog } from "@/lib/vaxpipe/gowe-types";

/**
 * One task's logs, read once it is opened (`enabled`) and a task is chosen.
 * `submissionId` is the submission that owns the task: the child's id for a
 * sub-workflow step (`VaxpipeStepNode.ownerSubmissionId`), not the run's.
 * Never stale: a finished task's log does not change.
 */
export function useVaxpipeTaskLog(
  submissionId: string,
  taskId: string | null,
  enabled: boolean,
) {
  return useApiQuery<VaxpipeTaskLog>({
    queryKey: ["vaxpipe", "task-log", submissionId, taskId],
    queryFn: ({ signal }) =>
      fetchVaxpipeTaskLog(submissionId, taskId ?? "", signal),
    enabled: enabled && taskId !== null,
    staleTime: Infinity,
  });
}
