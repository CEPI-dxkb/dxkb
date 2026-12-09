import { z } from "zod";

import {
  isMsaRequired,
  validateLigandInput,
} from "./protein-structure-prediction-form-utils";

/** The engines the form offers; the backend enum also has `alphafold`, which the legacy form never showed. */
export const predictionToolSchema = z.enum(
  ["auto", "boltz", "openfold", "chai", "esmfold", "esmfold2"],
  { error: "Choose a prediction engine (AlphaFold is not offered here)" },
);
export type PredictionTool = z.infer<typeof predictionToolSchema>;

export const ligandTypeSchema = z.enum(["ccd", "smiles"]);
export type LigandType = z.infer<typeof ligandTypeSchema>;

export const msaSourceSchema = z.enum(["none", "workspace", "server"]);
export type MsaSource = z.infer<typeof msaSourceSchema>;

const jobNameInvalidCharacters = /[():/\\]/;

/**
 * The legacy form enables Submit only when a biomolecule is picked, the output
 * folder and job name are set, an MSA is given for the engines that need one,
 * and the ligand lines are valid. Whether the engine fits the inputs is left to
 * the backend preflight, which rejects a mismatch at submit.
 */
export const proteinStructurePredictionFormSchema = z
  .object({
    tool: predictionToolSchema,
    input_file: z.string(),
    dna_file: z.string(),
    rna_file: z.string(),
    ligand_type: ligandTypeSchema,
    ligand_input: z.string(),
    msa_source: msaSourceSchema,
    msa_file: z.string(),
    output_path: z.string().trim().min(1, "Output folder is required"),
    output_file: z.string().trim().min(1, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    if (!data.input_file.trim() && !data.dna_file.trim() && !data.rna_file.trim()) {
      ctx.addIssue({
        code: "custom",
        message: "Select a protein, DNA or RNA file",
        path: ["input_file"],
      });
    }

    // As legacy's `_hasRequiredMsa`: only the engines that need an MSA ask for
    // the workspace file; the others submit without one (no `msa_file` sent).
    if (data.msa_source === "workspace") {
      if (isMsaRequired(data.tool) && !data.msa_file.trim()) {
        ctx.addIssue({
          code: "custom",
          message: "Select an MSA file from your workspace",
          path: ["msa_file"],
        });
      }
    } else if (data.msa_source === "none" && isMsaRequired(data.tool)) {
      ctx.addIssue({
        code: "custom",
        message:
          "This prediction tool requires an MSA. Choose a workspace MSA or the MSA server.",
        path: ["msa_source"],
      });
    }

    // Legacy's job-name box rejects ( ) / : and blanks a name with a slash or
    // backslash; the shared output-name check only looks for a taken name.
    const invalidNameCharacter = jobNameInvalidCharacters.exec(data.output_file);
    if (invalidNameCharacter) {
      ctx.addIssue({
        code: "custom",
        message: `This name contains invalid characters: '${invalidNameCharacter[0]}'`,
        path: ["output_file"],
      });
    }

    const ligandError = validateLigandInput(data.ligand_type, data.ligand_input);
    if (ligandError) {
      ctx.addIssue({
        code: "custom",
        message: ligandError,
        path: ["ligand_input"],
      });
    }
  });

export type ProteinStructurePredictionFormData = z.infer<
  typeof proteinStructurePredictionFormSchema
>;

/** `output_path` and `output_file` start empty: the page fills the folder from the user's default job folder and the job name from `defaultJobName` on the client, so the time stamp is not frozen at module load. */
export const defaultProteinStructurePredictionFormValues: ProteinStructurePredictionFormData =
  {
    tool: "auto",
    input_file: "",
    dna_file: "",
    rna_file: "",
    ligand_type: "ccd",
    ligand_input: "",
    msa_source: "none",
    msa_file: "",
    output_path: "",
    output_file: "",
  };
