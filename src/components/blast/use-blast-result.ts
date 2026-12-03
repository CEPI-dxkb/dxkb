import { useQuery } from "@tanstack/react-query";
import { blastResultPaths } from "@/lib/blast/result-paths";
import { getOutputFile, getOutputPath } from "@/lib/jobs/formatting";
import type { JobListItem } from "@/types/workspace";
import { loadBlastResult, shouldRetryBlastResult } from "./load-blast-result";

/**
 * The job's parsed `blast_out.json`, shared by the page's header (its program) and the Hits view: one query key, so
 * one request. The files never change once the job completed, but a re-run can reuse an output name, so the key has
 * `completed_time` to tell them apart. Off while the job records no output location.
 */
export function useBlastResult(task: JobListItem) {
  const outputPath = getOutputPath(task);
  const outputFile = getOutputFile(task);
  return useQuery({
    queryKey: ["blast-result", task.id, task.completed_time],
    queryFn: ({ signal }) =>
      loadBlastResult(blastResultPaths(outputPath, outputFile), signal),
    retry: shouldRetryBlastResult,
    staleTime: Infinity,
    enabled: Boolean(outputPath && outputFile),
  });
}
