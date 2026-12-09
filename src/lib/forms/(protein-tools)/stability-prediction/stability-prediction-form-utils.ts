import type { StabilityPredictionFormData } from "./stability-prediction-form-schema";

export const modeOptions: readonly {
  value: StabilityPredictionFormData["mode"];
  label: string;
}[] = [
  { value: "single", label: "Single" },
  { value: "additive", label: "Additive" },
  { value: "epistatic", label: "Epistatic" },
];

/** The line under the SSM Mode select, for the mode it shows. */
export const modeDescriptions: Readonly<
  Record<StabilityPredictionFormData["mode"], string>
> = {
  single: "Predicts single point mutations.",
  additive:
    "Predicts double mutations as the sum of two single mutations: fast, but naive.",
  epistatic:
    "Predicts double mutations from how the two interact: slower, but more accurate.",
};

// The cutoff selects are legacy's lists, kept as strings because a select
// value is a string; `transformStabilityPredictionParams` sends them as numbers.
export const thresholdOptions: readonly string[] = [
  "-0.5",
  "0.1",
  "0.25",
  "0.5",
  "0.75",
  "1",
  "2.5",
  "5",
  "100",
];

export const distanceOptions: readonly string[] = [
  "-0.5",
  "5",
  "10",
  "15",
  "20",
  "25",
  "50",
  "100",
];

/** Hidden in the legacy form and always sent as 256. */
export const batchSize = 256;

// D7: the wire values below are legacy-equivalent, so a run behaves as the live
// backend accepts today. They are the only two things a live check against the
// backend may change.

/** Legacy sends the strings "true" / "false" for the SS penalty select. */
export function encodeSsPenalty(value: boolean): unknown {
  return value ? "true" : "false";
}

/** Chains as the space-separated list legacy sends ("A, B" becomes "A B"). */
export function splitChains(chains: string): string {
  return chains
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .join(" ");
}

export function transformStabilityPredictionParams(
  data: StabilityPredictionFormData,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
    mode: data.mode,
    chains: splitChains(data.chains),
    threshold: Number(data.threshold),
    distance: Number(data.distance),
    ss_penalty: encodeSsPenalty(data.ss_penalty),
    batch_size: batchSize,
  };

  // The backend needs exactly one of pdb_id / pdb; pdb_source is form-only.
  if (data.pdb_source === "pdb_id") {
    params.pdb_id = data.pdb_id.trim().toUpperCase();
  } else {
    params.pdb = data.pdb_file.trim();
  }

  return params;
}
