import { z } from "zod";

import {
  addPdbSourceIssues,
  pdbSourceSchema,
} from "@/lib/forms/pdb-structure-source";

// A value import in this direction only: the utils file imports this one's
// types (`import type`, erased), so there is no runtime cycle.
import {
  distanceOptions,
  thresholdOptions,
} from "./stability-prediction-form-utils";

export const stabilityPredictionModeSchema = z.enum([
  "single",
  "additive",
  "epistatic",
]);

export const stabilityPredictionFormSchema = z
  .object({
    pdb_source: pdbSourceSchema,
    pdb_id: z.string(),
    pdb_file: z.string(),
    mode: stabilityPredictionModeSchema,
    chains: z.string(),
    // The cutoff selects keep their option values as strings; the transform
    // sends them as numbers, so a value outside the lists would reach the
    // backend as 0 or NaN.
    threshold: z
      .string()
      .refine(
        (value) => thresholdOptions.includes(value),
        "Select a threshold",
      ),
    distance: z
      .string()
      .refine((value) => distanceOptions.includes(value), "Select a distance"),
    ss_penalty: z.boolean(),
    output_path: z.string().trim().min(1, "Output folder is required"),
    output_file: z.string().trim().min(1, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    addPdbSourceIssues(data, ctx, { fileKey: "pdb_file" });
  });

export type StabilityPredictionFormData = z.infer<
  typeof stabilityPredictionFormSchema
>;

export const defaultStabilityPredictionFormValues: StabilityPredictionFormData =
  {
    pdb_source: "pdb_id",
    pdb_id: "",
    pdb_file: "",
    mode: "epistatic",
    chains: "",
    threshold: "100",
    distance: "100",
    ss_penalty: true,
    output_path: "",
    output_file: "",
  };
