import { getJobResultDotPath } from "@/lib/services/workspace/helpers";

/**
 * Workspace paths of an MSA job's outputs. They live in the job's hidden
 * folder: `<outputPath>/.<outputFile>/<outputFile>.afa` and
 * `<outputFile>_fasttree.nwk` (App-MSA.pl names both after the output file).
 */
export function msaResultPaths(
  outputPath: string,
  outputFile: string,
): { folder: string; alignment: string; tree: string } {
  const parent = outputPath.replace(/\/+$/, "");
  const folder = getJobResultDotPath({
    path: `${parent}/${outputFile}`,
    name: outputFile,
  });
  return {
    folder,
    alignment: `${folder}/${outputFile}.afa`,
    tree: `${folder}/${outputFile}_fasttree.nwk`,
  };
}
