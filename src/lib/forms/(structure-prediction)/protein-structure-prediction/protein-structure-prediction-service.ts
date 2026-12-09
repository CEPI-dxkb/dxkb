import { normalizeToArray } from "@/lib/rerun-utility";
import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  defaultProteinStructurePredictionFormValues,
  predictionToolSchema,
  type ProteinStructurePredictionFormData,
} from "./protein-structure-prediction-form-schema";
import {
  isMsaRequired,
  transformProteinStructurePredictionParams,
} from "./protein-structure-prediction-form-utils";

/** Ligand items are plain strings, or objects such as `{ ccd_code }` / `{ smiles_str }`; a one-item list may arrive as a bare value. */
function ligandListToText(value: unknown, key: string): string {
  return normalizeToArray<unknown>(value)
    .map((item) =>
      item !== null && typeof item === "object"
        ? (item as Record<string, unknown>)[key]
        : item,
    )
    .flatMap((item) => {
      const text =
        typeof item === "string" || typeof item === "number"
          ? String(item).trim()
          : "";
      return text ? [text] : [];
    })
    .join("\n");
}

export const proteinStructurePredictionService =
  createServiceDefinition<ProteinStructurePredictionFormData>({
    serviceName: "PredictStructure",
    defaultValues: defaultProteinStructurePredictionFormValues,
    transformParams: transformProteinStructurePredictionParams,
    rerun: {
      fields: [
        "tool",
        "input_file",
        "dna_file",
        "rna_file",
        "output_path",
        "output_file",
      ],
      onApply: (rerunData, form) => {
        if (typeof rerunData.msa_file === "string" && rerunData.msa_file) {
          form.setFieldValue("msa_source", "workspace");
          form.setFieldValue("msa_file", rerunData.msa_file);
        } else {
          // The form only submits Boltz-2, OpenFold 3 or Chai-1 without an msa_file when the source was
          // "Use MSA Server or Service" (it sends nothing for that), so restore it instead of "None",
          // which would leave Submit blocked for those engines.
          const tool = predictionToolSchema.safeParse(rerunData.tool);
          form.setFieldValue(
            "msa_source",
            tool.success && isMsaRequired(tool.data) ? "server" : "none",
          );
        }

        // A job with both lists reruns as CCD codes: the one input holds a single notation.
        const ccdText = ligandListToText(rerunData.ligand, "ccd_code");
        const smilesText = ligandListToText(rerunData.smiles, "smiles_str");
        if (ccdText) {
          form.setFieldValue("ligand_type", "ccd");
          form.setFieldValue("ligand_input", ccdText);
        } else if (smilesText) {
          form.setFieldValue("ligand_type", "smiles");
          form.setFieldValue("ligand_input", smilesText);
        }
      },
    },
  });
