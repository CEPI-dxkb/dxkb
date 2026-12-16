/** `<folder>/seqs/<name>.fasta`: the mafft alignment, not the `.fa` design sequences beside it. */
const alignmentFilePattern = /\/seqs\/[^/]+\.fasta$/;

/**
 * The workspace path of a ProteinMPNN job's alignment, read from the files the job recorded
 * (`jobSysMeta.output_files`, entries `[path, type]`).
 *
 * App-StructureSequencePrediction.pl names it `seqs/<PDB basename>.fasta` and copies its output tree
 * into a hidden folder at `<dot>/seqs/` or `<dot>/out/seqs/`, so the path is read from the files,
 * never built from the parameters.
 */
export function proteinMpnnAlignmentPath(outputFiles: unknown): string | null {
  if (!Array.isArray(outputFiles)) return null;
  for (const entry of outputFiles as unknown[]) {
    if (!Array.isArray(entry)) continue;
    const path: unknown = entry[0];
    if (typeof path === "string" && alignmentFilePattern.test(path)) {
      return path;
    }
  }
  return null;
}
