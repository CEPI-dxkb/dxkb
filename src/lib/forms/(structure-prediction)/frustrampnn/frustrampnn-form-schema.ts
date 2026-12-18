import { z } from "zod";

import {
  addPdbSourceIssues,
  pdbSourceSchema,
} from "@/lib/forms/pdb-structure-source";

const frustrampnnWeightsSchema = z.enum(["fireprot", "megascale"]);
export type FrustrampnnWeights = z.infer<typeof frustrampnnWeightsSchema>;

export const frustrampnnWeightOptions: {
  value: FrustrampnnWeights;
  label: string;
}[] = [
  { value: "fireprot", label: "FireProt" },
  { value: "megascale", label: "Megascale" },
];

/**
 * Single-character chain IDs separated by whitespace, or nothing (all chains). The backend
 * iterates the raw string per character, so "AB" or "A,C" would silently compute nothing; test the
 * trimmed value.
 */
export const frustrampnnChainsPattern = /^(?:[A-Za-z0-9](?:\s+[A-Za-z0-9])*)?$/;

export const frustrampnnFormSchema = z
  .object({
    pdb_source: pdbSourceSchema,
    pdb_id: z.string(),
    pdb: z.string(),
    weights: frustrampnnWeightsSchema,
    chains: z.string(),
    output_path: z.string().min(1, "Output folder is required"),
    output_file: z.string().min(1, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    addPdbSourceIssues(data, ctx, { fileKey: "pdb" });
    if (!frustrampnnChainsPattern.test(data.chains.trim())) {
      ctx.addIssue({
        code: "custom",
        message:
          "Enter single-character chain IDs separated by spaces, for example A C. Leave empty for all chains",
        path: ["chains"],
      });
    }
  });

export type FrustraMpnnFormData = z.infer<typeof frustrampnnFormSchema>;

export const defaultFrustrampnnFormValues: FrustraMpnnFormData = {
  pdb_source: "pdb_id",
  pdb_id: "",
  pdb: "",
  weights: "fireprot",
  chains: "",
  output_path: "",
  output_file: "",
};
