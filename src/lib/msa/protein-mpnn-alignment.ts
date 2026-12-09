/** `<folder>/seqs/<name>.fasta`: the mafft alignment, not the `.fa` design sequences beside it. */
const alignmentFilePattern = /\/seqs\/[^/]+\.fasta$/;

/**
 * The workspace path of a ProteinMPNN job's alignment, read from the files the job recorded
 * (`jobSysMeta.output_files`, entries `[path, type]`); null when none is there.
 *
 * App-StructureSequencePrediction.pl writes `seqs/<PDB basename>.fasta` (the PDB id, or the uploaded
 * file's name) and copies its output tree into the job's hidden folder. Neither the basename nor
 * whether the copy lands at `<dot>/seqs/` or `<dot>/out/seqs/` is derivable from the job's parameters,
 * so the path is taken from what the job recorded and never built.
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
