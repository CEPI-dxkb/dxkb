import { z } from "zod";
import {
  dnaModels,
  geneTreeBaseFields,
  proteinModels,
  treeSequencesSchema,
} from "@/lib/forms/gene-tree/gene-tree-shared";
import { defaultMetadataFields } from "@/lib/forms/genome-metadata-fields";

export const sequenceTypeSchema = z.enum([
  "feature_group",
  "aligned_dna_fasta",
  "aligned_protein_fasta",
  "feature_dna_fasta",
  "feature_protein_fasta",
]);

export const sequenceItemSchema = z.object({
  filename: z.string().min(1, "Sequence path is required"),
  type: sequenceTypeSchema,
});

export const geneProteinTreeFormSchema = z
  .object({
    alphabet: z.enum(["DNA", "Protein"], {
      error: "Alphabet must be selected",
    }),
    ...geneTreeBaseFields,
    sequences: treeSequencesSchema(sequenceItemSchema),
  })
  .superRefine((data, ctx) => {
    const isDNA = data.alphabet === "DNA";
    const validTypes = new Set(
      isDNA
        ? ["feature_group", "aligned_dna_fasta", "feature_dna_fasta"]
        : ["feature_group", "aligned_protein_fasta", "feature_protein_fasta"],
    );

    data.sequences.forEach((seq, index) => {
      if (!validTypes.has(seq.type)) {
        ctx.addIssue({
          code: "custom",
          message: `Sequence type ${seq.type} does not match selected alphabet ${data.alphabet}`,
          path: ["sequences", index, "type"],
        });
      }
    });

    const validModels: readonly { value: string }[] = isDNA
      ? dnaModels
      : proteinModels;
    if (!validModels.some((model) => model.value === data.substitution_model)) {
      ctx.addIssue({
        code: "custom",
        message: `Substitution model ${data.substitution_model} is not valid for ${data.alphabet} sequences`,
        path: ["substitution_model"],
      });
    }
  });

export type GeneProteinTreeFormData = z.infer<typeof geneProteinTreeFormSchema>;
export type SequenceItem = z.infer<typeof sequenceItemSchema>;

export const defaultGeneProteinTreeFormValues: GeneProteinTreeFormData = {
  alphabet: "DNA",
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
