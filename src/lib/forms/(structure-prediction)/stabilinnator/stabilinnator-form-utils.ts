import type { StabilinnatorFormData } from "./stabilinnator-form-schema";

export const stabilinnatorAnalysisTypeOptions: {
  value: StabilinnatorFormData["analysis_type"];
  label: string;
  help: string;
}[] = [
  {
    value: "both",
    label: "Both (proliNNator + disulfiNNate)",
    help: "Runs both analyses and reports ranked proline and disulfide sites.",
  },
  {
    value: "proline",
    label: "Proline sites (proliNNator)",
    help: "Scores every residue for substitution to proline. Positions that are already proline tend to score high and are flagged in the summary as already PRO.",
  },
  {
    value: "disulfide",
    label: "Disulfide sites (disulfiNNate)",
    help: "Scores cysteines for their likelihood of forming a disulfide bond. The annotated PDB carries a value on every residue, but only cysteines are meaningful; the ranked summary is filtered to them.",
  },
];

export const stabilinnatorThemeOptions: {
  value: StabilinnatorFormData["theme"];
  label: string;
}[] = [
  { value: "bvbrc", label: "BV-BRC" },
  { value: "editorial", label: "Editorial" },
];

export function transformStabilinnatorParams(
  data: StabilinnatorFormData,
): Record<string, unknown> {
  return {
    input_file: data.input_file.trim(),
    analysis_type: data.analysis_type,
    theme: data.theme,
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
  };
}
