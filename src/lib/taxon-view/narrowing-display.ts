import { formatInteger } from "@/lib/number-format";
import type { NarrowingGroups, NarrowingTaxon } from "./narrowing-taxa";
import { popularTaxaById } from "./popular-taxa";

export type NarrowingGroupId = "pathogens" | "families" | "tooLarge";

export interface NarrowingGroup {
  id: NarrowingGroupId;
  label: string;
  column: string;
  taxa: NarrowingTaxon[];
  genomes: number;
}

const overScaleMax = 100;
const minBarShare = 2;

function isPathogen(taxon: NarrowingTaxon): boolean {
  return popularTaxaById.get(taxon.taxonId)?.kind === "pathogen";
}

function buildGroup(
  id: NarrowingGroupId,
  label: string,
  column: string,
  taxa: NarrowingTaxon[],
): NarrowingGroup {
  return {
    id,
    label,
    column,
    taxa,
    genomes: taxa.reduce((sum, taxon) => sum + taxon.genomes, 0),
  };
}

/** The chooser's groups in rail order; an empty group would be a tab that leads nowhere, so it is left out. */
export function groupNarrowingTaxa(data: NarrowingGroups): NarrowingGroup[] {
  return [
    buildGroup("pathogens", "Pathogens", "Pathogen", data.selectable.filter(isPathogen)),
    buildGroup(
      "families",
      "Families",
      "Family",
      data.selectable.filter((taxon) => !isPathogen(taxon)),
    ),
    buildGroup("tooLarge", "Too large", "Still over the limit", data.tooLarge),
  ].filter((group) => group.taxa.length > 0);
}

/** How many times over the limit a scope is, for the header pill: "90×", "1.5×". */
export function overLimitPill(genomes: number, limit: number): string {
  const ratio = genomes / limit;
  return ratio >= 10
    ? `${formatInteger(Math.round(ratio))}×`
    : `${ratio.toFixed(1)}×`;
}

/** The same ratio for a list row, which keeps a second decimal just over the limit: "1.02×". */
export function overLimitRow(genomes: number, limit: number): string {
  const ratio = genomes / limit;
  if (ratio >= 10) return `${formatInteger(Math.round(ratio))}×`;
  return `${ratio.toFixed(ratio >= 2 ? 1 : 2)}×`;
}

export function percentOfLimit(genomes: number, limit: number): number {
  return Math.round((genomes / limit) * 100);
}

/** The width of a taxon's bar in percent; over-limit taxa would all fill a linear bar, so they sit on a log scale up to 100× the limit. */
export function barShare(genomes: number, limit: number): number {
  const ratio = genomes / limit;
  const share = ratio <= 1 ? ratio : Math.log(ratio) / Math.log(overScaleMax);
  return Math.max(minBarShare, Math.min(100, Math.round(share * 100)));
}
