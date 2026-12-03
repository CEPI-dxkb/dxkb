import { getJobResultDotPath } from "@/lib/services/workspace/helpers";

/**
 * Workspace paths of a BLAST job's outputs. They live in the job's hidden
 * folder: `<outputPath>/.<outputFile>/blast_out.json`.
 */
export function blastResultPaths(
  outputPath: string,
  outputFile: string,
): { json: string; metadata: string; folder: string } {
  const parent = outputPath.replace(/\/+$/, "");
  const folder = getJobResultDotPath({
    path: `${parent}/${outputFile}`,
    name: outputFile,
  });
  return {
    folder,
    json: `${folder}/blast_out.json`,
    metadata: `${folder}/blast_out.metadata.json`,
  };
}
