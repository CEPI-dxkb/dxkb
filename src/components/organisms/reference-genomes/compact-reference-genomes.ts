import type { ReferenceGenome } from "@/lib/services/organisms/reference-genomes";

/**
 * Compact RSC wire tuple for one reference/representative genome row.
 * Omits repeated object keys and drops trailing empty `genbank_accessions`.
 */
export type CompactReferenceGenomeRow =
  | readonly [genomeId: string, genomeName: string, referenceGenome: string]
  | readonly [
      genomeId: string,
      genomeName: string,
      referenceGenome: string,
      genbankAccessions: string,
    ];

export function compactReferenceGenomes(
  rows: readonly ReferenceGenome[],
): CompactReferenceGenomeRow[] {
  return rows.map((row) =>
    row.genbank_accessions
      ? [
          row.genome_id,
          row.genome_name,
          row.reference_genome,
          row.genbank_accessions,
        ]
      : [row.genome_id, row.genome_name, row.reference_genome],
  );
}

function isCompactReferenceGenomeRow(
  row: ReferenceGenome | CompactReferenceGenomeRow,
): row is CompactReferenceGenomeRow {
  return Array.isArray(row);
}

export function expandReferenceGenomes(
  rows: readonly (ReferenceGenome | CompactReferenceGenomeRow)[],
): ReferenceGenome[] {
  return rows.map((row) =>
    isCompactReferenceGenomeRow(row)
      ? {
          genome_id: row[0],
          genome_name: row[1],
          reference_genome: row[2],
          genbank_accessions: row[3] ?? "",
        }
      : row,
  );
}
