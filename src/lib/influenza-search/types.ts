/**
 * Form state of the Influenza Search page (a port of the legacy BV-BRC
 * `InfluenzaSearch`). Pure data: the clears and visibility rules live in
 * `normalize.ts`, the static lists and presets in `options.ts`.
 */

/**
 * `segment` is kept so a legacy `#fluSearch=` bookmark that names it still
 * parses; the page does not offer it (there is no top-level sequence list), and
 * restoring a bookmark maps it to `genome`.
 */
export type FluDataType = "genome" | "segment" | "protein";

export type FluVirusType = "A" | "B" | "C" | "D";

/** Canonical order: a selection is always stored in this order. */
export const fluVirusTypes: readonly FluVirusType[] = ["A", "B", "C", "D"];

export type FluSegment = "PB2" | "PB1" | "PA" | "HA" | "NP" | "NA" | "M" | "NS";

export type FluSequenceStatus = "" | "Complete" | "Partial";

/** The most values a multi-select (host, country, H, N, subtypes) holds. */
export const maxMultiSelect = 5;

export type FluAdvancedOperator = "AND" | "OR" | "NOT";

export type FluAdvancedKind = "str" | "numeric" | "date";

/** One "Additional criteria" row; `value` is for `str`, `from`/`to` for the rest. */
export interface FluAdvancedRow {
  op: FluAdvancedOperator;
  column: string;
  kind: FluAdvancedKind;
  value?: string;
  from?: string;
  to?: string;
}

export interface FluSearchState {
  dataType: FluDataType;
  /** Canonical order, at least one. */
  virusTypes: FluVirusType[];
  excludeDeprecated: boolean;
  completeGenome: boolean;
  hostGroup: string;
  /** At most `maxMultiSelect`. */
  hostName: string[];
  geographicGroup: string;
  /** At most `maxMultiSelect`. */
  isolationCountry: string[];
  stateProvince: string;
  collectionDateFrom: string;
  collectionDateTo: string;
  fullCollectionDate: boolean;
  season: string;
  strainName: string;
  lengthFrom: string;
  lengthTo: string;
  sequenceStatus: FluSequenceStatus;
  accessions: string;
  segments: FluSegment[];
  /** H numbers as strings (`"5"`), at most `maxMultiSelect`. */
  haSubtype: string[];
  /** N numbers as strings (`"1"`), at most `maxMultiSelect`. */
  naSubtype: string[];
  /** Flu A full subtypes (`"H5N1"`), at most `maxMultiSelect`. */
  fullSubtype: string[];
  /** Flu B subtypes (`"Victoria"`), at most `maxMultiSelect`. */
  fluBSubtype: string[];
  h1CladeGlobal: string;
  h1CladeUs: string;
  h3Clade: string;
  h5Clade: string;
  subclade: string;
  /** Protein only. */
  gene: string;
  /** Protein only. */
  product: string;
  bioproject: string;
  submissionDateFrom: string;
  submissionDateTo: string;
  isolationSource: string;
  passage: string;
  advanced: FluAdvancedRow[];
  showAdvanced: boolean;
}

/** Genome / Strain, influenza A, deprecated genomes excluded, everything else empty. */
export const defaultFluSearchState: FluSearchState = {
  dataType: "genome",
  virusTypes: ["A"],
  excludeDeprecated: true,
  completeGenome: false,
  hostGroup: "",
  hostName: [],
  geographicGroup: "",
  isolationCountry: [],
  stateProvince: "",
  collectionDateFrom: "",
  collectionDateTo: "",
  fullCollectionDate: false,
  season: "",
  strainName: "",
  lengthFrom: "",
  lengthTo: "",
  sequenceStatus: "",
  accessions: "",
  segments: [],
  haSubtype: [],
  naSubtype: [],
  fullSubtype: [],
  fluBSubtype: [],
  h1CladeGlobal: "",
  h1CladeUs: "",
  h3Clade: "",
  h5Clade: "",
  subclade: "",
  gene: "",
  product: "",
  bioproject: "",
  submissionDateFrom: "",
  submissionDateTo: "",
  isolationSource: "",
  passage: "",
  advanced: [],
  showAdvanced: false,
};
