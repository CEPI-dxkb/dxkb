import {
  virusFamilies,
  type VirusFamily,
} from "@/components/organisms/virus-families/virus-families-data";

export interface PopularTaxon {
  taxonId: string;
  name: string;
  kind: "pathogen" | "family";
}

function familiesOf(
  column: (typeof virusFamilies)[number],
): readonly VirusFamily[] {
  return column.group === null
    ? column.subGroups.flatMap((subGroup) => subGroup.families)
    : column.families;
}

function listPopularTaxa(): PopularTaxon[] {
  const byId = new Map<string, PopularTaxon>();
  for (const family of virusFamilies.flatMap(familiesOf)) {
    for (const pathogen of family.pathogens) {
      byId.set(String(pathogen.taxonId), {
        taxonId: String(pathogen.taxonId),
        name: pathogen.name,
        kind: "pathogen",
      });
    }
  }
  for (const family of virusFamilies.flatMap(familiesOf)) {
    const taxonId = String(family.taxonId);
    if (!byId.has(taxonId)) {
      byId.set(taxonId, { taxonId, name: family.name, kind: "family" });
    }
  }
  return [...byId.values()];
}

/** The viruses the Viruses landing page features: pathogens a non-expert would search for, then their families. */
export const popularTaxa: readonly PopularTaxon[] = listPopularTaxa();

export const popularTaxaById: ReadonlyMap<string, PopularTaxon> = new Map(
  popularTaxa.map((taxon) => [taxon.taxonId, taxon]),
);
