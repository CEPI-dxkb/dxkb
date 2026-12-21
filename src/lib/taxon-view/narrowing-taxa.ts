import { popularTaxaById } from "./popular-taxa";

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

const maxSelectable = 12;
const maxTooLarge = 6;
const minPopularSelectable = 4;
const popularFirst = { pathogen: 0, family: 1 } as const;

function byPopularity(first: NarrowingTaxon, second: NarrowingTaxon): number {
  const kinds =
    popularFirst[popularTaxaById.get(first.taxonId)?.kind ?? "family"] -
    popularFirst[popularTaxaById.get(second.taxonId)?.kind ?? "family"];
  return kinds === 0 ? second.genomes - first.genomes : kinds;
}

function named(taxon: NarrowingTaxon): NarrowingTaxon {
  const popular = popularTaxaById.get(taxon.taxonId);
  return popular ? { ...taxon, taxonName: popular.name } : taxon;
}

function withoutRepeats(taxa: NarrowingTaxon[]): NarrowingTaxon[] {
  const seen = new Set<string>();
  return taxa.filter(
    (taxon) => !seen.has(taxon.taxonId) && seen.add(taxon.taxonId),
  );
}

/**
 * The taxa worth offering for a scope: the featured viruses inside it (pathogens before families,
 * the most sequenced first, under their familiar names), topped up with the scope's own children
 * only when fewer than a handful of those fit under the limit.
 */
export function suggestNarrowingTaxa(
  popularRows: readonly Record<string, unknown>[],
  childRows: readonly Record<string, unknown>[],
  limit: number,
): NarrowingGroups {
  const popular = partitionNarrowingTaxa(
    popularRows.filter((row) => popularTaxaById.has(String(row.taxon_id))),
    limit,
  );
  const children = partitionNarrowingTaxa(childRows, limit);
  const popularSelectable = popular.selectable.map(named).sort(byPopularity);
  const popularTooLarge = popular.tooLarge.map(named).sort(byPopularity);
  const enough = popularSelectable.length >= minPopularSelectable;
  return {
    selectable: withoutRepeats(
      enough
        ? popularSelectable
        : [...popularSelectable, ...children.selectable],
    ).slice(0, maxSelectable),
    tooLarge: withoutRepeats(
      enough ? popularTooLarge : [...popularTooLarge, ...children.tooLarge],
    ).slice(0, maxTooLarge),
  };
}
