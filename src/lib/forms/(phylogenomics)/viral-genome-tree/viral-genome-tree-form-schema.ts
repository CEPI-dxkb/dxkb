import { z } from "zod";
import {
  dnaModels,
  geneTreeBaseFields,
  treeSequencesSchema,
} from "@/lib/forms/gene-tree/gene-tree-shared";
import { defaultMetadataFields } from "@/lib/forms/genome-metadata-fields";

export const viralGenomeSequenceTypeSchema = z.enum([
  "genome_group",
  "aligned_dna_fasta",
  "feature_dna_fasta",
]);

export const viralGenomeSequenceItemSchema = z.object({
  filename: z.string().min(1, "Sequence path is required"),
  type: viralGenomeSequenceTypeSchema,
});

export const viralGenomeTreeFormSchema = z
  .object({
    ...geneTreeBaseFields,
    sequences: treeSequencesSchema(viralGenomeSequenceItemSchema),
  })
  .superRefine((data, ctx) => {
    if (!dnaModels.some((model) => model.value === data.substitution_model)) {
      ctx.addIssue({
        code: "custom",
        message: `Substitution model ${data.substitution_model} is not valid for genome sequences`,
        path: ["substitution_model"],
      });
    }
  });

export type ViralGenomeTreeFormData = z.infer<typeof viralGenomeTreeFormSchema>;
export type ViralGenomeSequenceItem = z.infer<
  typeof viralGenomeSequenceItemSchema
>;

export const defaultViralGenomeTreeFormValues: ViralGenomeTreeFormData = {
  recipe: "RAxML",
  substitution_model: "GTR",
  trim_threshold: "0",
  gap_threshold: "0",
  sequences: [],
  metadata_fields: defaultMetadataFields
    .filter((f) => f.selected)
    .map((f) => f.id),
  output_path: "",
  output_file: "",
};
