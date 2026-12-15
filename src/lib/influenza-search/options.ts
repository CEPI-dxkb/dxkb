/**
 * Static option lists and presets of the Influenza Search page. Facet-driven
 * lists (continent, season, subtype, clades, ...) come from the Data API and
 * live in the options hook, not here.
 */
import type { FluSearchState, FluSegment, FluSequenceStatus, FluVirusType } from "./types";

/** Species-level taxon ids of the four influenza genera; genomes match on `taxon_lineage_ids`. */
export const fluTaxonIds = {
  A: 2955291,
  B: 2955465,
  C: 2955935,
  D: 2955744,
} as const satisfies Record<FluVirusType, number>;

export const fluVirusTypeLabels = {
  A: "Influenza A",
  B: "Influenza B",
  C: "Influenza C",
  D: "Influenza D",
} as const satisfies Record<FluVirusType, string>;

/** Segment boxes in display order. */
export const fluSegments: readonly FluSegment[] = [
  "PB2",
  "PB1",
  "PA",
  "HA",
  "NP",
  "NA",
  "M",
  "NS",
];

/** The `segment` value of a genome segment, e.g. PB2 is segment 1. */
export const fluSegmentNumbers = {
  PB2: 1,
  PB1: 2,
  PA: 3,
  HA: 4,
  NP: 5,
  NA: 6,
  M: 7,
  NS: 8,
} as const satisfies Record<FluSegment, number>;

export const fluHostGroups: readonly string[] = [
  "Human",
  "Non-human Mammal",
  "Avian",
  "Insect",
  "Fish",
  "Plant",
  "Environment",
  "Sea Mammal",
  "Crustaceans",
  "Lab host",
  "Amphibian",
];

export const fluSequenceStatuses: readonly Exclude<FluSequenceStatus, "">[] = [
  "Complete",
  "Partial",
];

export interface FluNumberOption {
  /** The number as a string, which is what the state and the RQL hold. */
  value: string;
  /** What the select shows ("H5"). */
  label: string;
}

function numberOptions(prefix: string, count: number): readonly FluNumberOption[] {
  return Array.from({ length: count }, (_, index) => {
    const value = String(index + 1);
    return { value, label: `${prefix}${value}` };
  });
}

/** H1 to H18. */
export const fluHaSubtypeOptions = numberOptions("H", 18);

/** N1 to N11. */
export const fluNaSubtypeOptions = numberOptions("N", 11);

export interface FluPreset {
  id: string;
  label: string;
  /** Applied on top of `defaultFluSearchState`, so a preset always starts from a reset form. */
  apply: Partial<FluSearchState>;
}

/** The legacy "Predefined search" chips, in their legacy order. */
export const fluPresets: readonly FluPreset[] = [
  {
    id: "h5n1_2024",
    label: "H5N1 Outbreak 2024",
    apply: {
      virusTypes: ["A"],
      fullSubtype: ["H5N1"],
      collectionDateFrom: "2024-01-01",
      collectionDateTo: "2026-12-31",
      completeGenome: true,
    },
  },
  {
    id: "h5n1_2321e",
    label: "H5N1 Avian 2.3.2.1e",
    apply: {
      virusTypes: ["A"],
      fullSubtype: ["H5N1"],
      hostGroup: "Avian",
      h5Clade: "2.3.2.1e",
    },
  },
  {
    id: "h5n1_2344b",
    label: "H5N1 Human 2.3.4.4b",
    apply: {
      virusTypes: ["A"],
      fullSubtype: ["H5N1"],
      hostGroup: "Human",
      hostName: ["Human"],
      h5Clade: "2.3.4.4b",
    },
  },
];
