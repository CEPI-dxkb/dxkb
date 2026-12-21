import { z } from "zod";
import { getFastaErrorMessage, validateFastaForBlast } from "@/lib/fasta-validation";

export const baseFormSchema = z.object({
  input_type: z.enum(["aa", "dna"]),
  db_type: z.enum(["fna", "ffn", "faa", "frn"]),
  db_source: z.enum([
    "precomputed_database",
    "genome_list",
    "genome_group",
    "feature_group",
    "taxon_list",
    "fasta_file",
  ]),
  db_precomputed_database: z.enum([
    "bacteria-archaea",
    "viral-reference",
    "selGenome",
    "selGroup",
    "selFeatureGroup",
    "selTaxon",
    "selFasta",
  ]),
  blast_program: z.enum(["blastn", "blastp", "blastx", "tblastn"]),
  output_file: z.string().min(1, "Output file name is required"),
  output_path: z.string().min(1, "Output path is required"),
  blast_max_hits: z
    .number()
    .refine((val) => [1, 10, 20, 50, 100, 500, 5000].includes(val), {
        error: "blast_max_hits must be one of: 1, 10, 20, 50, 100, 500, 5000"
    }),
  blast_evalue_cutoff: z
    .number()
    .refine(
      (val) =>
        [0.0001, 0.001, 0.01, 0.1, 1, 10, 100, 1000, 10000].includes(val),
      {
          error: "blast_evalue_cutoff must be one of: 0.0001, 0.001, 0.01, 0.1, 1, 10, 100, 1000, 10000"
    },
    ),
  // UI-only: open the job page (`/jobs/<id>`) after submit. `transformBlastParams` never sends it.
  viewResults: z.boolean(),
});

export const inputSourceFormSchema = z.discriminatedUnion("input_source", [
  z.object({
    input_source: z.literal("fasta_data"),
    input_fasta_data: z
      .string()
      .refine((text) => text.trim() !== "", "FASTA sequence is required"),
  }),
  z.object({
    input_source: z.literal("fasta_file"),
    input_fasta_file: z.string().min(1, "FASTA file is required"),
  }),
  z.object({
    input_source: z.literal("feature_group"),
    input_feature_group: z.string().min(1, "Feature group is required"),
  }),
]);

export const databaseConditionalFieldsSchema = z.object({
  db_genome_list: z.array(z.string()).optional(),
  db_genome_group: z.string().optional(),
  db_feature_group: z.string().optional(),
  db_taxon_list: z.array(z.string()).optional(),
  db_fasta_file: z.string().optional(),
});

export const completeFormSchema = baseFormSchema
  .and(inputSourceFormSchema)
  .and(databaseConditionalFieldsSchema)
  .superRefine((data, ctx) => {
    if (data.db_precomputed_database === "selGenome") {
      if (!data.db_genome_list || data.db_genome_list.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "At least one genome must be selected",
          path: ["db_genome_list"],
        });
      }
    } else if (data.db_precomputed_database === "selGroup") {
      if (!data.db_genome_group || data.db_genome_group.trim() === "") {
        ctx.addIssue({
          code: "custom",
          message: "Genome group is required",
          path: ["db_genome_group"],
        });
      }
    } else if (data.db_precomputed_database === "selFeatureGroup") {
      if (!data.db_feature_group || data.db_feature_group.trim() === "") {
        ctx.addIssue({
          code: "custom",
          message: "Feature group is required",
          path: ["db_feature_group"],
        });
      }
    } else if (data.db_precomputed_database === "selTaxon") {
      if (!data.db_taxon_list || data.db_taxon_list.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "At least one taxon must be selected",
          path: ["db_taxon_list"],
        });
      }
    } else if (data.db_precomputed_database === "selFasta") {
      if (!data.db_fasta_file || data.db_fasta_file.trim() === "") {
        ctx.addIssue({
          code: "custom",
          message: "FASTA file is required",
          path: ["db_fasta_file"],
        });
      }
    }
    if (
      data.input_source === "fasta_data" &&
      data.input_fasta_data.trim() !== ""
    ) {
      const fasta = validateFastaForBlast(
        data.input_fasta_data,
        data.blast_program,
      );
      if (!fasta.valid) {
        ctx.addIssue({
          code: "custom",
          message: getFastaErrorMessage(fasta, data.blast_program.toUpperCase()),
          path: ["input_fasta_data"],
        });
      }
    }
  });

export type BlastFormData = z.infer<typeof completeFormSchema>;

export { defaultBlastFormValues } from "./blast-defaults";
