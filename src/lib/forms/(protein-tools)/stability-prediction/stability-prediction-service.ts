import { rerunBooleanValue } from "@/lib/rerun-utility";
import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  defaultStabilityPredictionFormValues,
  stabilityPredictionModeSchema,
  type StabilityPredictionFormData,
} from "./stability-prediction-form-schema";
import {
  distanceOptions,
  thresholdOptions,
  transformStabilityPredictionParams,
} from "./stability-prediction-form-utils";

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** A cutoff the select offers, as the string the select holds; anything else is dropped. */
function optionValue(
  value: unknown,
  options: readonly string[],
): string | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const text = String(value);
  return options.includes(text) ? text : undefined;
}

/** Stored chains as the form's one string: a string as is, an array of strings joined by single spaces; anything else is dropped. */
function chainsValue(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value.join(" ");
  }
  return undefined;
}

export const stabilityPredictionService =
  createServiceDefinition<StabilityPredictionFormData>({
    serviceName: "StabilityPrediction",
    defaultValues: defaultStabilityPredictionFormValues,
    transformParams: transformStabilityPredictionParams,
    rerun: {
      fields: ["output_path", "output_file"],
      onApply: (rerunData, form) => {
        // Only a mode the form offers; anything else keeps the default.
        const mode = stabilityPredictionModeSchema.safeParse(rerunData.mode);
        if (mode.success) form.setFieldValue("mode", mode.data);

        // The form field is a string, and splitChains reads it with .trim().
        const chains = chainsValue(rerunData.chains);
        if (chains !== undefined) form.setFieldValue("chains", chains);

        // A job carries exactly one of pdb_id / pdb; pdb_source is form-only.
        if (nonEmptyString(rerunData.pdb_id)) {
          form.setFieldValue("pdb_source", "pdb_id");
          form.setFieldValue("pdb_id", rerunData.pdb_id);
        } else if (nonEmptyString(rerunData.pdb)) {
          form.setFieldValue("pdb_source", "pdb_file");
          form.setFieldValue("pdb_file", rerunData.pdb);
        }

        const threshold = optionValue(rerunData.threshold, thresholdOptions);
        if (threshold !== undefined) form.setFieldValue("threshold", threshold);

        const distance = optionValue(rerunData.distance, distanceOptions);
        if (distance !== undefined) form.setFieldValue("distance", distance);

        // A job without it keeps the form's default (on) instead of reading as off.
        if (rerunData.ss_penalty != null) {
          form.setFieldValue(
            "ss_penalty",
            rerunBooleanValue(rerunData.ss_penalty),
          );
        }
      },
    },
  });
