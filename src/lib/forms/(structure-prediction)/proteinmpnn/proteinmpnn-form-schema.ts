import { z } from "zod";
import { isPdbId } from "@/lib/protein-structure-view/mode";

export const proteinMpnnPdbSourceSchema = z.enum(["pdb_id", "pdb_file"]);
type ProteinMpnnPdbSource = z.infer<typeof proteinMpnnPdbSourceSchema>;

const proteinMpnnModelNames = [
  "v_48_002",
  "v_48_010",
  "v_48_020",
  "v_48_030",
] as const;
const proteinMpnnModelSchema = z.enum(proteinMpnnModelNames);

export const proteinMpnnModelOptions = proteinMpnnModelNames.map((name) => ({
  value: name,
  label: name,
}));

/** No CA-only weights exist for this model (legacy form disables the option too). */
export const caOnlyUnsupportedModel = "v_48_030";

export const proteinMpnnPdbSourceOptions: {
  value: ProteinMpnnPdbSource;
  label: string;
}[] = [
  { value: "pdb_id", label: "Precomputed Structures" },
  { value: "pdb_file", label: "Upload a PDB File" },
];

const chainsPattern = /^[A-Za-z0-9]+([\s,]+[A-Za-z0-9]+)*$/;
const aminoAcidLettersPattern = /^[A-Za-z]*$/;

export const proteinMpnnFormSchema = z
  .object({
    pdb_source: proteinMpnnPdbSourceSchema,
    pdb_id: z.string(),
    pdb: z.string(),
    pdb_path_chains: z
      .string()
      .trim()
      .refine((value) => value === "" || chainsPattern.test(value), {
        message: "Enter chain ids separated by spaces or commas, e.g. A B C",
      }),
    model_name: proteinMpnnModelSchema,
    ca_only: z.boolean(),
    use_soluble_model: z.boolean(),
    omit_AAs: z
      .string()
      .trim()
      .regex(aminoAcidLettersPattern, "Use amino acid letters only, e.g. AC"),
    backbone_noise: z.number().min(0, "Backbone noise cannot be negative"),
    num_seq_per_target: z
      .number()
      .int("Enter a whole number")
      .min(1, "Generate at least one sequence"),
    sampling_temp: z.number().gt(0, "Sampling temperature must be above 0"),
    pssm_multi: z
      .number()
      .min(0, "PSSM multi must be between 0 and 1")
      .max(1, "PSSM multi must be between 0 and 1"),
    output_path: z.string().trim().min(1, "Output folder is required"),
    output_file: z.string().trim().min(1, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    if (data.pdb_source === "pdb_id") {
      const id = data.pdb_id.trim();
      if (!id) {
        ctx.addIssue({ code: "custom", path: ["pdb_id"], message: "PDB ID is required" });
      } else if (!isPdbId(id)) {
        ctx.addIssue({ code: "custom", path: ["pdb_id"], message: "Invalid PDB ID" });
      }
    } else if (!data.pdb.trim()) {
      ctx.addIssue({ code: "custom", path: ["pdb"], message: "PDB file is required" });
    }
    if (data.ca_only && data.model_name === caOnlyUnsupportedModel) {
      ctx.addIssue({
        code: "custom",
        path: ["ca_only"],
        message: `CA Only is not available for model ${caOnlyUnsupportedModel}`,
      });
    }
  });

export type ProteinMpnnFormData = z.infer<typeof proteinMpnnFormSchema>;

export const defaultProteinMpnnFormValues: ProteinMpnnFormData = {
  pdb_source: "pdb_id",
  pdb_id: "",
  pdb: "",
  pdb_path_chains: "",
  model_name: "v_48_020",
  ca_only: false,
  use_soluble_model: false,
  omit_AAs: "X",
  backbone_noise: 0,
  num_seq_per_target: 1,
  sampling_temp: 0.1,
  pssm_multi: 0,
  output_path: "",
  output_file: "",
};
