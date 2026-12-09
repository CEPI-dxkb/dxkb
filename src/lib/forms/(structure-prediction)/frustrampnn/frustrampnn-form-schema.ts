import { z } from "zod";

import { isPdbId } from "@/lib/protein-structure-view/mode";

/** Where the structure comes from. Form-only: the backend gets `pdb_id` or `pdb`, never this. */
export const pdbSourceSchema = z.enum(["pdb_id", "pdb_file"]);
export type PdbSource = z.infer<typeof pdbSourceSchema>;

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
 * Single-character chain IDs separated by whitespace, or nothing (all chains).
 * The backend iterates the raw string per character, so "AB" or "A,C" would
 * silently compute nothing. Test it against the trimmed value.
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
    if (data.pdb_source === "pdb_id") {
      const pdbId = data.pdb_id.trim();
      if (!pdbId) {
        ctx.addIssue({
          code: "custom",
          message: "PDB ID is required",
          path: ["pdb_id"],
        });
      } else if (!isPdbId(pdbId)) {
        ctx.addIssue({
          code: "custom",
          message:
            "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ",
          path: ["pdb_id"],
        });
      }
    }
    if (data.pdb_source === "pdb_file" && !data.pdb.trim()) {
      ctx.addIssue({
        code: "custom",
        message: "PDB file is required",
        path: ["pdb"],
      });
    }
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
