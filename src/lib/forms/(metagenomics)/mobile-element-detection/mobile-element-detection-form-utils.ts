import {
  rerunAssemblyAdvancedOptions,
  rerunNumber,
  transformAssemblyAdvanced,
  transformAssemblyLibraries,
} from "@/lib/forms/assembly-params";
import { rerunBooleanValue } from "@/lib/rerun-utility";

import {
  genomadCompositionValues,
  genomadFilteringPresetValues,
  mobileElementRecipeValues,
  type MobileElementDetectionFormData,
} from "./mobile-element-detection-form-schema";

export const mobileElementRecipes = [
  { value: "auto", label: "Auto" },
  { value: "unicycler", label: "Unicycler" },
  { value: "spades", label: "SPAdes" },
  { value: "canu", label: "Canu" },
  { value: "meta-spades", label: "metaSPAdes" },
  { value: "plasmid-spades", label: "plasmidSPAdes" },
  { value: "single-cell", label: "MDA (single-cell)" },
  { value: "flye", label: "Flye" },
  { value: "meta-flye", label: "metaFlye" },
  { value: "megahit", label: "MegaHit" },
];

const genomadFilteringPresetLabels: Record<
  (typeof genomadFilteringPresetValues)[number],
  string
> = {
  none: "None",
  conservative: "Conservative",
  relaxed: "Relaxed",
};

export const genomadFilteringPresetOptions = genomadFilteringPresetValues.map(
  (value) => ({ value, label: genomadFilteringPresetLabels[value] }),
);

const genomadCompositionLabels: Record<
  (typeof genomadCompositionValues)[number],
  string
> = {
  auto: "Auto",
  metagenome: "Metagenome",
  virome: "Virome",
};

export const genomadCompositionOptions = genomadCompositionValues.map(
  (value) => ({ value, label: genomadCompositionLabels[value] }),
);

export const mobileElementInputTypeOptions = [
  { value: "contigs", label: "Contigs (FASTA)" },
  { value: "reads", label: "Reads" },
] as const;

/** The geNomad switches of Advanced Options: form key and label (the wire keys are below). */
export const genomadSwitchFields = [
  ["restart", "Restart analysis"],
  ["verbose", "Verbose output"],
  ["lenient_taxonomy", "Lenient taxonomy"],
  ["full_ictv_lineage", "Full ICTV lineage"],
  ["cleanup", "Cleanup intermediate files"],
  ["force_auto", "Force auto composition"],
] as const;

/**
 * The Advanced Options fields that can hold an error (range checks, Canu's genome size); the page
 * keeps the section open while one of them shows an error. Keep it in step with the number fields
 * `AssemblyAdvancedOptions` renders (`src/components/services/assembly/assembly-advanced-options.tsx`,
 * with `showMaxBases`) plus `debug` in the page's `GenomadOptions`.
 */
export const mobileElementAdvancedFieldNames = [
  "genome_size",
  "target_depth",
  "racon_iter",
  "pilon_iter",
  "min_contig_len",
  "min_contig_cov",
  "max_bases",
  "debug",
] as const;

/** `[form field, wire key]`: the backend spec spells four of these with hyphens. */
const genomadBooleanFields = [
  ["restart", "restart"],
  ["verbose", "verbose"],
  ["cleanup", "cleanup"],
  ["lenient_taxonomy", "lenient-taxonomy"],
  ["full_ictv_lineage", "full-ictv-lineage"],
  ["force_auto", "force-auto"],
] as const;

export function transformMobileElementDetectionParams(
  data: MobileElementDetectionFormData,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    input_type: data.input_type,
    output_path: data.output_path,
    output_file: data.output_file.trim(),
  };

  if (data.input_type === "contigs") {
    params.input_file = data.input_file.trim();
    return params;
  }

  Object.assign(
    params,
    transformAssemblyLibraries(data),
    transformAssemblyAdvanced(data),
  );
  params.recipe = data.recipe;
  if (data.max_bases !== undefined) params.max_bases = data.max_bases;
  // The backend rejects an empty enum, so "None" omits the key.
  if (data.filtering_preset !== "none") {
    params["filtering-preset"] = data.filtering_preset;
  }
  params.composition = data.composition;
  for (const [formKey, wireKey] of genomadBooleanFields) {
    params[wireKey] = data[formKey];
  }
  // Omitted when emptied, as `transformAssemblyAdvanced` omits the other emptied numbers; the
  // backend then applies its default, 0. A set value is sent, 0 included.
  if (data.debug !== undefined) params.debug = data.debug;
  return params;
}

function firstDefined(
  data: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const key of keys) {
    if (data[key] != null) return data[key];
  }
  return undefined;
}

function enumValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | undefined {
  return typeof value === "string" &&
    (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/**
 * The form values a rerun restores outside the shared Advanced Options (the page applies those
 * through `rerunAssemblyAdvancedOptions`). A value the form cannot hold is left out, so the
 * field keeps its default; `filtering_preset` falls back to "none".
 */
export function mobileElementDetectionRerunValues(
  data: Record<string, unknown>,
): Partial<MobileElementDetectionFormData> {
  const values: Partial<MobileElementDetectionFormData> = {
    input_type: data.input_type === "reads" ? "reads" : "contigs",
    filtering_preset:
      enumValue(
        firstDefined(data, "filtering-preset", "filtering_preset"),
        genomadFilteringPresetValues,
      ) ?? "none",
  };

  const recipe = enumValue(data.recipe, mobileElementRecipeValues);
  if (recipe) values.recipe = recipe;

  const composition = enumValue(data.composition, genomadCompositionValues);
  if (composition) values.composition = composition;

  for (const [formKey, wireKey] of genomadBooleanFields) {
    const raw = firstDefined(data, wireKey, formKey);
    if (raw != null) values[formKey] = rerunBooleanValue(raw);
  }

  const debug = rerunNumber(data.debug);
  if (
    debug !== undefined &&
    Number.isInteger(debug) &&
    debug >= 0 &&
    debug <= 3
  ) {
    values.debug = debug;
  }

  const maxBases = rerunNumber(data.max_bases);
  if (maxBases !== undefined && maxBases > 0) values.max_bases = maxBases;

  return values;
}

/** Re-exported so the page has one import site for everything a rerun restores. */
export { rerunAssemblyAdvancedOptions };
