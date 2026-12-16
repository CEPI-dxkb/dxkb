import { useQuery } from "@tanstack/react-query";
import { blastResultPaths } from "@/lib/blast/result-paths";
import { getOutputFile, getOutputPath } from "@/lib/jobs/formatting";
import type { JobListItem } from "@/types/workspace";
import { loadBlastResult, shouldRetryBlastResult } from "./load-blast-result";

/**
 * The parsed `blast_out.json`, one query shared by the header and the Hits view. A re-run can reuse an output name, so
 * the key has `completed_time` to tell them apart.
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
