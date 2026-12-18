import { z } from "zod";
import {
  libraryWithAssemblyOptionsSchema,
  type LibraryWithAssemblyOptions,
} from "@/lib/forms/shared-schemas";
import { buildBaseLibraryItem } from "@/lib/forms/tanstack-library-selection";
import { rerunBooleanValue } from "@/lib/rerun-utility";
import type { Library } from "@/types/services";

/**
 * The parameter layer the assembly-style services share (Genome Assembly, Mobile Element Detection):
 * input libraries and the Advanced Options. A service spreads the shapes into its own `z.object({...})`
 * beside its `recipe` and output fields; never `.extend()` a refined object.
 */

/** `recipe`, `output_path` and `output_file` stay in each service's own schema. */
export const assemblyLibrariesShape = {
  paired_end_libs: z.array(libraryWithAssemblyOptionsSchema).optional(),
  single_end_libs: z.array(libraryWithAssemblyOptionsSchema).optional(),
  srr_ids: z.array(z.string()).optional(),
};

export const assemblyAdvancedShape = {
  genome_size: z.number().optional(),

  trim: z.boolean().optional(),
  normalize: z.boolean().optional(),
  filtlong: z.boolean().optional(),

  target_depth: z.number().optional(),

  racon_iter: z.number().min(0).max(4).optional(),
  pilon_iter: z.number().min(0).max(4).optional(),

  min_contig_len: z.number().min(100).max(100000).optional(),
  min_contig_cov: z.number().min(0).max(100000).optional(),
};

const assemblyRecipeLabels = {
  auto: "Auto",
  unicycler: "Unicycler",
  spades: "SPAdes",
  canu: "Canu",
  "meta-spades": "metaSPAdes",
  "plasmid-spades": "plasmidSPAdes",
  "single-cell": "MDA (single-cell)",
  flye: "Flye",
  "meta-flye": "metaFlye",
  megahit: "MegaHit",
} as const;

type AssemblyRecipe = keyof typeof assemblyRecipeLabels;

export function assemblyRecipeOptions(values: readonly AssemblyRecipe[]) {
  return values.map((value) => ({ value, label: assemblyRecipeLabels[value] }));
}

export type AssemblyLibrariesValues = z.infer<
  z.ZodObject<typeof assemblyLibrariesShape>
>;
export type AssemblyAdvancedValues = z.infer<
  z.ZodObject<typeof assemblyAdvancedShape>
>;

/** Canu cannot run without an expected genome size. */
export function needsCanuGenomeSize(data: {
  recipe?: string;
  genome_size?: number;
}): boolean {
  if (data.recipe !== "canu") return false;
  return !(data.genome_size !== undefined && data.genome_size > 0);
}

/** Drops the form-only `_`-prefixed keys (`_id`, `_type`) from a library. */
function stripPrivateKeys(
  lib: LibraryWithAssemblyOptions,
): Record<string, unknown> {
  const libData: Record<string, unknown> = {};

  Object.keys(lib).forEach((key) => {
    if (!key.startsWith("_")) {
      libData[key] = lib[key as keyof typeof lib];
    }
  });

  return libData;
}

export function transformAssemblyLibraries(
  data: AssemblyLibrariesValues,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};

  if (data.paired_end_libs && data.paired_end_libs.length > 0) {
    params.paired_end_libs = data.paired_end_libs.map(stripPrivateKeys);
  }

  if (data.single_end_libs && data.single_end_libs.length > 0) {
    params.single_end_libs = data.single_end_libs.map(stripPrivateKeys);
  }

  if (data.srr_ids && data.srr_ids.length > 0) {
    params.srr_ids = data.srr_ids;
  }

  return params;
}

export function transformAssemblyAdvanced(
  data: AssemblyAdvancedValues,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};

  if (data.genome_size !== undefined && data.genome_size > 0) {
    params.genome_size = data.genome_size;
  }

  if (data.trim !== undefined) {
    params.trim = data.trim;
  }

  if (data.normalize !== undefined) {
    params.normalize = data.normalize;
  }

  if (data.filtlong !== undefined) {
    params.filtlong = data.filtlong;
  }

  if (data.target_depth !== undefined) {
    params.target_depth = data.target_depth;
  }

  if (data.racon_iter !== undefined) {
    params.racon_iter = data.racon_iter;
  }

  if (data.pilon_iter !== undefined) {
    params.pilon_iter = data.pilon_iter;
  }

  if (data.min_contig_len !== undefined) {
    params.min_contig_len = data.min_contig_len;
  }

  if (data.min_contig_cov !== undefined) {
    params.min_contig_cov = data.min_contig_cov;
  }

  return params;
}

export const genomeSizeUnitOptions = [
  { value: "M", label: "M" },
  { value: "K", label: "K" },
];

export function calculateGenomeSize(
  expectedGenomeSize: number,
  genomeSizeUnit: "M" | "K",
): number {
  const multiplier = genomeSizeUnit === "M" ? 1000000 : 1000;
  return expectedGenomeSize * multiplier;
}

export interface GenomeSizeDisplay {
  count: number;
  unit: "M" | "K";
}

/** Whole megabases show in M, anything else in K, rounded to the nearest whole kilobase. */
export function genomeSizeDisplay(bases: number): GenomeSizeDisplay {
  if (bases % 1000000 === 0) return { count: bases / 1000000, unit: "M" };
  return { count: Math.round(bases / 1000), unit: "K" };
}

const rerunAdvancedNumberFields = [
  "target_depth",
  "racon_iter",
  "pilon_iter",
  "min_contig_len",
  "min_contig_cov",
] as const;

const rerunAdvancedBooleanFields = ["trim", "normalize", "filtlong"] as const;

export function rerunNumber(value: unknown): number | undefined {
  // Number("") and Number("  ") are 0, not unset.
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    return undefined;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/**
 * The Advanced Options a job ran with, as form values.
 * `values.genome_size` keeps the job's exact bases so a non-whole-kilobase size resubmits unchanged.
 */
export function rerunAssemblyAdvancedOptions(data: Record<string, unknown>): {
  values: Partial<AssemblyAdvancedValues>;
  genomeSize?: GenomeSizeDisplay;
} {
  const values: Partial<AssemblyAdvancedValues> = {};
  for (const field of rerunAdvancedNumberFields) {
    const value = rerunNumber(data[field]);
    if (value !== undefined) values[field] = value;
  }
  for (const field of rerunAdvancedBooleanFields) {
    if (data[field] != null) values[field] = rerunBooleanValue(data[field]);
  }
  const bases = rerunNumber(data.genome_size);
  if (bases === undefined || bases <= 0) return { values };
  values.genome_size = bases;
  return { values, genomeSize: genomeSizeDisplay(bases) };
}

/** A library picked in the form, as the form item the schema holds. */
export function mapAssemblyLibrary(
  library: Library,
): LibraryWithAssemblyOptions {
  if (library.type === "paired")
    return {
      ...buildBaseLibraryItem(library),
      platform: library.platform || "infer",
      interleaved: library.interleaved || false,
      read_orientation_outward: library.read_orientation_outward || false,
    };
  if (library.type === "single")
    return {
      ...buildBaseLibraryItem(library),
      platform: library.platform || "infer",
    };
  return buildBaseLibraryItem(library);
}

/**
 * The `getLibraryExtra` of a rerun: `library` is the job's raw library record, whose booleans the
 * backend stores as "true"/"false" strings, so they go through `rerunBooleanValue`, not `!!`.
 */
export function assemblyLibraryExtra(
  library: Record<string, string>,
  kind: "paired" | "single" | "sra",
): Partial<Library> {
  if (kind === "paired")
    return {
      platform: library.platform || "infer",
      interleaved: rerunBooleanValue(library.interleaved),
      read_orientation_outward: rerunBooleanValue(
        library.read_orientation_outward,
      ),
    };
  if (kind === "single") return { platform: library.platform || "infer" };
  return {};
}
