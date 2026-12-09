import { rerunBooleanValue } from "@/lib/rerun-utility";
import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  caOnlyUnsupportedModel,
  defaultProteinMpnnFormValues,
  type ProteinMpnnFormData,
} from "./proteinmpnn-form-schema";
import { transformProteinMpnnParams } from "./proteinmpnn-form-utils";

const numericFields = [
  "backbone_noise",
  "num_seq_per_target",
  "sampling_temp",
  "pssm_multi",
] as const;
const booleanFields = ["ca_only", "use_soluble_model"] as const;

/** A stored number, or `undefined` when there is none: `Number("")` is 0, which would turn a blank value into a real one. */
function rerunNumber(value: unknown): number | undefined {
  if (value == null) return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export const proteinMpnnService =
  createServiceDefinition<ProteinMpnnFormData>({
    serviceName: "StructureSequencePrediction",
    defaultValues: defaultProteinMpnnFormValues,
    transformParams: transformProteinMpnnParams,
    rerun: {
      fields: [
        "pdb_id",
        "pdb",
        "pdb_path_chains",
        "model_name",
        "omit_AAs",
        "output_path",
      ],
      onApply: (rerunData, form) => {
        const hasId =
          typeof rerunData.pdb_id === "string" &&
          rerunData.pdb_id.trim() !== "";
        form.setFieldValue("pdb_source", hasId ? "pdb_id" : "pdb_file");
        // That model has no CA-only weights: a stored "true" would lock the form
        // behind a disabled checkbox and its error.
        const caOnlyUnavailable =
          rerunData.model_name === caOnlyUnsupportedModel;
        for (const field of booleanFields) {
          if (rerunData[field] != null) {
            const value =
              field === "ca_only" && caOnlyUnavailable
                ? false
                : rerunBooleanValue(rerunData[field]);
            form.setFieldValue(field, value);
          }
        }
        for (const field of numericFields) {
          const value = rerunNumber(rerunData[field]);
          if (value !== undefined) form.setFieldValue(field, value);
        }
      },
    },
  });
