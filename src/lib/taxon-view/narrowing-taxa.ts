export interface NarrowingTaxon {
  taxonId: string;
  taxonName: string;
  genomes: number;
}

export interface NarrowingGroups {
  selectable: NarrowingTaxon[];
  tooLarge: NarrowingTaxon[];
}

function readTaxon(row: Record<string, unknown>): NarrowingTaxon | undefined {
  const { taxon_id: id, taxon_name: name, genomes } = row;
  if (typeof id !== "number" && typeof id !== "string") return undefined;
  const taxonId = String(id);
  if (!/^(?=.*[1-9])\d+$/.test(taxonId)) return undefined;
  if (typeof name !== "string" || name === "") return undefined;
  if (typeof genomes !== "number" || !Number.isFinite(genomes) || genomes <= 0) {
    return undefined;
  }
  return { taxonId, taxonName: name, genomes };
}

export function partitionNarrowingTaxa(
  rows: readonly Record<string, unknown>[],
  limit: number,
): NarrowingGroups {
  const groups: NarrowingGroups = { selectable: [], tooLarge: [] };
  for (const row of rows) {
    const taxon = readTaxon(row);
    if (!taxon) continue;
    (taxon.genomes <= limit ? groups.selectable : groups.tooLarge).push(taxon);
  }
  return groups;
}
