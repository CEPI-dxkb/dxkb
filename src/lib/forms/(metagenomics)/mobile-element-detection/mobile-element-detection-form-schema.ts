import { z } from "zod";

import {
  assemblyAdvancedShape,
  assemblyLibrariesShape,
  hasReadLibrary,
  needsCanuGenomeSize,
} from "@/lib/forms/assembly-params";
import { formatInteger } from "@/lib/number-format";

export const mobileElementRecipeValues = [
  "auto",
  "unicycler",
  "spades",
  "canu",
  "meta-spades",
  "plasmid-spades",
  "single-cell",
  "flye",
  "meta-flye",
  "megahit",
] as const;

/** "none" is the form's own value for "send no `filtering-preset`". */
export const genomadFilteringPresetValues = [
  "none",
  "conservative",
  "relaxed",
] as const;

export const genomadCompositionValues = [
  "auto",
  "metagenome",
  "virome",
] as const;

export const genomadShape = {
  filtering_preset: z.enum(genomadFilteringPresetValues),
  composition: z.enum(genomadCompositionValues),
  restart: z.boolean(),
  verbose: z.boolean(),
  lenient_taxonomy: z.boolean(),
  full_ictv_lineage: z.boolean(),
  cleanup: z.boolean(),
  force_auto: z.boolean(),
  // Optional like the other reads-only numbers: an emptied box is `undefined`, which must not fail
  // the object (that would block a Contigs submit and skip every reads-mode check). The 0-3 range
  // is checked in the reads branch of the refinement, as `readsOnlyRanges` are.
  debug: z.number().optional(),
};

export const defaultGenomadValues = {
  filtering_preset: "none",
  composition: "auto",
  restart: true,
  verbose: true,
  lenient_taxonomy: false,
  full_ictv_lineage: true,
  cleanup: true,
  force_auto: false,
  debug: 0,
} as const;

/**
 * The bounds the legacy form put on its reads-only numbers. They are checked in the reads branch
 * of the refinement, not on the fields: a value typed in Reads mode stays in the form after a switch
 * to Contigs, where nothing but `input_file` is sent and so nothing but `input_file` may block the
 * submit.
 */
const readsOnlyRanges = [
  { field: "racon_iter", label: "Racon iterations", min: 0, max: 4 },
  { field: "pilon_iter", label: "Pilon iterations", min: 0, max: 4 },
  { field: "min_contig_len", label: "Min. contig length", min: 100, max: 100_000 },
  { field: "min_contig_cov", label: "Min. contig coverage", min: 0, max: 100_000 },
  { field: "genome_size", label: "Genome size", min: 100_000, max: 10_000_000 },
  { field: "target_depth", label: "Target genome coverage", min: 100, max: 500 },
  {
    field: "max_bases",
    label: "Maximum bases",
    min: 1_000_000,
    max: 100_000_000_000,
  },
] as const;

export const mobileElementDetectionFormSchema = z
  .object({
    input_type: z.enum(["contigs", "reads"]),
    input_file: z.string(),
    ...assemblyLibrariesShape,
    recipe: z.enum(mobileElementRecipeValues),
    ...assemblyAdvancedShape,
    // These keys come after the spread so they replace the shared bounded ones with plain
    // numbers; `readsOnlyRanges` checks the bounds in reads mode only.
    racon_iter: z.number().optional(),
    pilon_iter: z.number().optional(),
    min_contig_len: z.number().optional(),
    min_contig_cov: z.number().optional(),
    genome_size: z.number().optional(),
    target_depth: z.number().optional(),
    max_bases: z.number().optional(),
    ...genomadShape,
    output_path: z.string().min(1, "Output folder is required"),
    // Not `.trim()`: the form keeps what the user typed, and the transform trims it.
    output_file: z
      .string()
      .refine((value) => value.trim().length > 0, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    if (data.input_type === "contigs") {
      if (!data.input_file.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["input_file"],
          message: "Contigs file is required",
        });
      }
      return; // Contigs mode sends only the input and output fields, so only those are checked.
    }

    if (!hasReadLibrary(data)) {
      ctx.addIssue({
        code: "custom",
        path: ["paired_end_libs"],
        message: "At least one library (paired, single, or SRA) must be provided",
      });
    }

    // On the list, not the item: the page renders the libraries' errors for `paired_end_libs`.
    for (const lib of data.paired_end_libs ?? []) {
      if (lib.read1 && lib.read1 === lib.read2) {
        ctx.addIssue({
          code: "custom",
          path: ["paired_end_libs"],
          message: `READ FILE 1 and READ FILE 2 cannot be the same (${lib.read1})`,
        });
      }
    }

    if (needsCanuGenomeSize(data)) {
      ctx.addIssue({
        code: "custom",
        path: ["genome_size"],
        message: "Genome size is required when using Canu assembly strategy",
      });
    }

    for (const { field, label, min, max } of readsOnlyRanges) {
      const value = data[field];
      if (value !== undefined && (value < min || value > max)) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `${label} must be between ${formatInteger(min)} and ${formatInteger(max)}`,
        });
      }
    }

    // Unset is no error, as for `readsOnlyRanges`; the transform then omits it.
    if (
      data.debug !== undefined &&
      (!Number.isInteger(data.debug) || data.debug < 0 || data.debug > 3)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["debug"],
        message: "Debug level must be a whole number from 0 to 3",
      });
    }
  });

export type MobileElementDetectionFormData = z.infer<
  typeof mobileElementDetectionFormSchema
>;

export const defaultMobileElementDetectionFormValues: MobileElementDetectionFormData =
  {
    input_type: "contigs",
    input_file: "",
    paired_end_libs: [],
    single_end_libs: [],
    srr_ids: [],
    recipe: "auto",
    genome_size: 5_000_000,
    trim: false,
    normalize: false,
    filtlong: false,
    target_depth: 200,
    racon_iter: 2,
    pilon_iter: 2,
    min_contig_len: 300,
    min_contig_cov: 5,
    max_bases: 10_000_000_000,
    ...defaultGenomadValues,
    output_path: "",
    output_file: "",
  };
