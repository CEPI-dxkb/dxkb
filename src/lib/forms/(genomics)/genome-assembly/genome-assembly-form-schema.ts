import { z } from "zod";
import {
  assemblyAdvancedShape,
  assemblyLibrariesShape,
  hasReadLibrary,
  needsCanuGenomeSize,
} from "@/lib/forms/assembly-params";
import {
  libraryWithAssemblyOptionsSchema,
  type LibraryWithAssemblyOptions,
} from "@/lib/forms/shared-schemas";

export const librarySchema = libraryWithAssemblyOptionsSchema;
export type LibraryItem = LibraryWithAssemblyOptions;

export const genomeAssemblyFormSchema = z
  .object({
    ...assemblyLibrariesShape,

    recipe: z.string().min(1, "Assembly strategy is required"),
    output_path: z.string().min(1, "Output folder is required"),
    output_file: z.string().min(1, "Output name is required"),

    ...assemblyAdvancedShape,
  })
  .refine((data) => hasReadLibrary(data), {
    path: ["paired_end_libs"],
    error: "At least one library (paired, single, or SRA) must be provided",
  })
  .refine((data) => !needsCanuGenomeSize(data), {
    path: ["genome_size"],
    error: "Genome size is required when using Canu assembly strategy",
  });

export type GenomeAssemblyFormData = z.infer<typeof genomeAssemblyFormSchema>;

export const defaultGenomeAssemblyFormValues: GenomeAssemblyFormData = {
  paired_end_libs: [],
  single_end_libs: [],
  srr_ids: [],
  recipe: "auto",
  output_path: "",
  output_file: "",
  genome_size: 5000000,
  trim: true,
  normalize: true,
  filtlong: true,
  target_depth: 200,
  racon_iter: 2,
  pilon_iter: 2,
  min_contig_len: 300,
  min_contig_cov: 5,
};
