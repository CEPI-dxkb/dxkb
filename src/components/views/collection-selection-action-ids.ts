import type { SearchActionId } from "@/components/search/search-action-bar";

export const strainSelectionActionIds = [
  "copyRows",
  "services",
  "genomes",
  "group",
] as const satisfies readonly SearchActionId[];

export const genomeSelectionActionIds = [
  "copyRows",
  "services",
  "genomes",
  "group",
] as const satisfies readonly SearchActionId[];

/** Legacy's AMR Phenotypes grid has no GENOMES action. */
export const amrSelectionActionIds = [
  "copyRows",
  "services",
  "group",
] as const satisfies readonly SearchActionId[];

export const sequenceSelectionActionIds = [
  "copyRows",
  "services",
  "genomes",
  "group",
] as const satisfies readonly SearchActionId[];

/**
 * Without GENOMES: the BLAST hits rail passes this set with no
 * `genomeIdField`, so GENOMES there would read feature IDs (a follow-up). The
 * Features collection uses `featureCollectionSelectionActionIds`.
 */
export const featureSelectionActionIds = [
  "copyRows",
  "services",
  "group",
] as const satisfies readonly SearchActionId[];

export const featureCollectionSelectionActionIds = [
  "copyRows",
  "services",
  "genomes",
  "group",
] as const satisfies readonly SearchActionId[];

export const copyAndServicesSelectionActionIds = [
  "copyRows",
  "services",
] as const satisfies readonly SearchActionId[];

export const interactionSelectionActionIds = [
  "copyRows",
  "services",
  "ppiFeatures",
  "group",
] as const satisfies readonly SearchActionId[];

export const servicesOnlySelectionActionIds = [
  "services",
] as const satisfies readonly SearchActionId[];
