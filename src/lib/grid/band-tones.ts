import type { DataResource } from "@/lib/data-api/types";

/**
 * The seven tones a panel band, a `PanelChip` (`Badge variant="tone"`) and a
 * status mark share. A tone colours the tint, the border and the icon or dot;
 * the text on it stays `text-foreground` (plan §5.1).
 */
export type PanelTone =
  | "success"
  | "destructive"
  | "warning"
  | "info"
  | "neutral"
  | "teal"
  | "violet";

/** The field of a record that colours its band, and its values' tones (keys trimmed and lower-cased). */
export interface BandToneSpec {
  field: string;
  tones: Readonly<Record<string, PanelTone>>;
}

/**
 * One spec per Data API resource, so a resource added to `dataResources` fails
 * typecheck until it gets one. A value not listed here is `neutral`.
 *
 * The values were checked against the public Data API's facet counts on
 * 2026-12-10 (`eq(<field>,*)&facet((field,<field>),(mincount,1))`): listed
 * values that do not occur were dropped (taxonomy "superkingdom", which NCBI
 * renamed "domain", so "domain" and the new "realm" are violet in its place;
 * strain "swine"; ppi "predicted"; surveillance "indeterminate";
 * serology "inconclusive", "indeterminate", "equivocal"), surveillance's
 * "inconclusive" is spelled "Unknown or inconclusive", and the open rows
 * (protein_feature, experiment, bioset, sequence_feature) give their three
 * commonest values info, teal and violet.
 */
export const bandToneSpecs: Readonly<Record<DataResource, BandToneSpec>> = {
  genome: {
    field: "genome_status",
    // Complete 10.4M, Partial 4.5M, WGS 1.5M, Deprecated 769k, Plasmid 16k.
    tones: { complete: "success", wgs: "info", plasmid: "violet" },
  },
  genome_sequence: {
    field: "topology",
    tones: { circular: "teal", linear: "info" },
  },
  genome_amr: {
    field: "resistant_phenotype",
    tones: {
      resistant: "destructive",
      nonsusceptible: "destructive",
      intermediate: "warning",
      "susceptible-dose dependent": "warning",
      susceptible: "success",
    },
  },
  genome_feature: {
    field: "feature_type",
    tones: {
      cds: "info",
      trna: "teal",
      rrna: "teal",
      ncrna: "teal",
      misc_rna: "teal",
      tmrna: "teal",
      mat_peptide: "violet",
      pseudogene: "warning",
    },
  },
  protein_feature: {
    field: "source",
    // Gene3D 27.7M, Pfam 27.6M, PANTHER 27.0M.
    tones: { gene3d: "info", pfam: "teal", panther: "violet" },
  },
  epitope: {
    field: "epitope_type",
    tones: {
      "linear peptide": "info",
      "discontinuous peptide": "violet",
      "non-peptidic": "teal",
    },
  },
  epitope_assay: {
    field: "assay_result",
    tones: {
      positive: "success",
      "positive-high": "success",
      "positive-intermediate": "success",
      "positive-low": "warning",
      negative: "neutral",
    },
  },
  surveillance: {
    field: "pathogen_test_interpretation",
    tones: {
      positive: "destructive",
      negative: "success",
      "unknown or inconclusive": "warning",
    },
  },
  serology: {
    field: "test_interpretation",
    tones: { positive: "destructive", negative: "success" },
  },
  strain: {
    field: "host_group",
    tones: { human: "info", avian: "teal" },
  },
  protein_structure: {
    field: "method",
    tones: {
      "x-ray diffraction": "info",
      "solution nmr": "teal",
      "electron microscopy": "violet",
    },
  },
  experiment: {
    field: "exp_type",
    // Transcript Quantification 896, Protein Quantification 16, Lipid Quantification 4.
    tones: {
      "transcript quantification": "info",
      "protein quantification": "teal",
      "lipid quantification": "violet",
    },
  },
  bioset: {
    field: "bioset_type",
    // Differential 5,771, Microarray Differential Expression 552, MS-Proteomics Differential Abundance 160.
    tones: {
      differential: "info",
      "microarray differential expression": "teal",
      "ms-proteomics differential abundance": "violet",
    },
  },
  sequence_feature: {
    field: "sf_category",
    // Epitope 14,310, Functional 2,474, Structural 1,668.
    tones: { epitope: "info", functional: "teal", structural: "violet" },
  },
  ppi: {
    field: "evidence",
    tones: { experimental: "success", computational: "teal" },
  },
  sp_gene: {
    field: "property",
    tones: {
      "antibiotic resistance": "destructive",
      "virulence factor": "warning",
      "drug target": "info",
      transporter: "teal",
      "essential gene": "violet",
      "human homolog": "neutral",
    },
  },
  taxonomy: {
    field: "taxon_rank",
    tones: {
      // NCBI's top ranks: "domain" (its rename of superkingdom) and "realm"
      // (viruses) join the other ranks above family.
      realm: "violet",
      domain: "violet",
      kingdom: "violet",
      phylum: "violet",
      class: "violet",
      order: "violet",
      family: "info",
      genus: "info",
      species: "teal",
      subspecies: "teal",
      strain: "teal",
      "no rank": "neutral",
    },
  },
};

function firstValue(value: unknown): unknown {
  return Array.isArray(value) ? (value as unknown[])[0] : value;
}

/**
 * The band tone of a record, and the value that drove it (trimmed, as stored;
 * `null` when the field is missing or empty). An array field uses its first
 * element; a missing, empty or unlisted value is `neutral`.
 */
export function bandTone(
  resource: DataResource,
  row: Readonly<Record<string, unknown>> | null,
): { tone: PanelTone; value: string | null } {
  const spec = bandToneSpecs[resource];
  const raw = firstValue(row?.[spec.field]);
  const value =
    typeof raw === "string" || typeof raw === "number"
      ? String(raw).trim()
      : "";
  if (value === "") return { tone: "neutral", value: null };
  const key = value.toLowerCase();
  // Own keys only, so a value like "constructor" is not read off the prototype.
  const tone = Object.hasOwn(spec.tones, key) ? spec.tones[key] : "neutral";
  return { tone, value };
}
