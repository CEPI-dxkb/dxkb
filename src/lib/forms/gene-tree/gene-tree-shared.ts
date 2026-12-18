import { z } from "zod";

export const maxSequences = 5000;

export const dnaModels = [
  { value: "GTR", label: "GTR" },
  { value: "TN93", label: "TN93" },
  { value: "HKY85", label: "HKY85" },
  { value: "F84", label: "F84" },
  { value: "F81", label: "F81" },
  { value: "K80", label: "K80" },
  { value: "JC69", label: "JC69" },
] as const;

export const proteinModels = [
  { value: "LG", label: "LG" },
  { value: "WAG", label: "WAG" },
  { value: "JTT", label: "JTT" },
  { value: "Blosum62", label: "Blosum62" },
  { value: "Dayhoff", label: "Dayhoff" },
  { value: "HIVw", label: "HIVw" },
  { value: "HIVb", label: "HIVb" },
] as const;

function thresholdSchema(name: string) {
  return z.string().refine(
    (val) => {
      const num = parseFloat(val);
      return !isNaN(num) && num >= 0 && num <= 1;
    },
    { error: `${name} threshold must be a number between 0 and 1` },
  );
}

export function treeSequencesSchema<T extends z.ZodType>(item: T) {
  return z
    .array(item)
    .min(1, "At least one sequence must be selected")
    .max(
      maxSequences,
      `Maximum of ${String(maxSequences)} sequences allowed`,
    );
}

export const geneTreeBaseFields = {
  recipe: z.enum(["RAxML", "PhyML", "FastTree"], {
    error: "Recipe must be selected",
  }),
  substitution_model: z.string().min(1, "Substitution model is required"),
  trim_threshold: thresholdSchema("Trim"),
  gap_threshold: thresholdSchema("Gap"),
  metadata_fields: z.array(z.string()).optional(),
  output_path: z.string().min(1, "Output folder is required"),
  output_file: z.string().min(1, "Output name is required"),
};

export type GeneTreeFormBase = z.infer<z.ZodObject<typeof geneTreeBaseFields>>;

export function checkDuplicateSequence<
  T extends { filename: string; type: string },
>(sequences: readonly T[], filename: string, type: T["type"]): boolean {
  return sequences.some(
    (seq) => seq.filename === filename && seq.type === type,
  );
}

export function checkSequenceLimit(sequences: readonly unknown[]): boolean {
  return sequences.length >= maxSequences;
}
