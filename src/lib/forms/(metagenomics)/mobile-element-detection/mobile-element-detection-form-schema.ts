import { z } from "zod";

import {
  assemblyAdvancedShape,
  assemblyLibrariesShape,
  hasReadLibrary,
  needsCanuGenomeSize,
} from "@/lib/forms/assembly-params";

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

export const genomadShape = {
  filtering_preset: z.enum(["none", "conservative", "relaxed"]), // "none" = omit the wire key
  composition: z.enum(["auto", "metagenome", "virome"]),
  restart: z.boolean(),
  verbose: z.boolean(),
  lenient_taxonomy: z.boolean(),
  full_ictv_lineage: z.boolean(),
  cleanup: z.boolean(),
  force_auto: z.boolean(),
  debug: z.number().int().min(0).max(3),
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

export const mobileElementDetectionFormSchema = z
  .object({
    input_type: z.enum(["contigs", "reads"]),
    input_file: z.string(),
    ...assemblyLibrariesShape,
    recipe: z.enum(mobileElementRecipeValues),
    ...assemblyAdvancedShape,
    // Legacy dijit ranges; Genome Assembly's shape has no bounds for these.
    // These keys come after the spread so they replace the shared ones.
    genome_size: z.number().min(100_000).max(10_000_000).optional(),
    target_depth: z.number().min(100).max(500).optional(),
    max_bases: z.number().min(1_000_000).max(100_000_000_000).optional(),
    ...genomadShape,
    output_path: z.string().min(1, "Output folder is required"),
    output_file: z.string().min(1, "Output name is required"),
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
      return; // nothing assembly-related is validated in contigs mode
    }

    if (!hasReadLibrary(data)) {
      ctx.addIssue({
        code: "custom",
        path: ["paired_end_libs"],
        message: "At least one library (paired, single, or SRA) must be provided",
      });
    }

    for (const [index, lib] of (data.paired_end_libs ?? []).entries()) {
      if (lib.read1 && lib.read1 === lib.read2) {
        ctx.addIssue({
          code: "custom",
          path: ["paired_end_libs", index],
          message: "READ FILE 1 and READ FILE 2 cannot be the same",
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
