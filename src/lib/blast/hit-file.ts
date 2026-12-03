import type { BlastHitDetail } from "./hit-details";
import { hitTableColumns, hitTableText } from "./parse-blast-output";
import type { BlastHit } from "./types";

/**
 * A table column id -> the file columns (by index into `hitTableColumns`) it
 * stands for: Genome writes the genome name and id, Alignment the subject
 * coordinates (Hit from, Hit to). A table column not listed here (the feature
 * link column, say) writes nothing.
 */
const fileColumnsOfTableColumn: Record<string, readonly number[]> = {
  queryId: [0],
  subjectId: [1],
  genomeName: [2, 3],
  refseqLocusTag: [4],
  gene: [5],
  product: [6],
  subjectLength: [7],
  alignLength: [8],
  identityPercent: [9],
  queryCoverPercent: [10],
  subjectCoverPercent: [11],
  bitScore: [12],
  evalue: [13],
  alignment: [14, 15],
};

/** Every file column, or the ones the given table columns stand for, in file order. */
function fileColumnIndexes(
  visibleColumnIds: readonly string[] | undefined,
): number[] {
  const all = hitTableColumns.map((_, index) => index);
  if (!visibleColumnIds) return all;
  const wanted = new Set(
    visibleColumnIds.flatMap((id) =>
      Object.hasOwn(fileColumnsOfTableColumn, id)
        ? fileColumnsOfTableColumn[id]
        : [],
    ),
  );
  return all.filter((index) => wanted.has(index));
}

const fileTypes = {
  tsv: "text/plain;charset=utf-8",
  csv: "text/csv;charset=utf-8",
} as const;

/**
 * The hit table as a Text (tab-separated) or CSV file, written in the browser
 * for the rail's Download tile. The columns and cell rules are
 * `hitTableText`'s (`parse-blast-output.ts`): all 16 columns, or, when `visibleColumnIds` (the table's visible column ids) is
 * given, only the file columns those stand for, in file order. `details` is the
 * Data API lookup by subject id, which the gene and RefSeq locus tag read.
 */
export function hitTableFile(
  hits: readonly BlastHit[],
  details: ReadonlyMap<string, BlastHitDetail>,
  format: "tsv" | "csv",
  visibleColumnIds: readonly string[] | undefined,
): Blob {
  const text = hitTableText(
    hits,
    details,
    format,
    fileColumnIndexes(visibleColumnIds),
  );
  return new Blob([text], { type: fileTypes[format] });
}
