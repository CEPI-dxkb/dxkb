import { z } from "zod";

export const stabilinnatorAnalysisTypeSchema = z.enum([
  "both",
  "proline",
  "disulfide",
]);
export const stabilinnatorThemeSchema = z.enum(["bvbrc", "editorial"]);

export const stabilinnatorFormSchema = z.object({
  input_file: z.string().trim().min(1, "Protein structure is required"),
  analysis_type: stabilinnatorAnalysisTypeSchema,
  theme: stabilinnatorThemeSchema,
  output_path: z.string().trim().min(1, "Output folder is required"),
  output_file: z.string().trim().min(1, "Output name is required"),
});

export type StabilinnatorFormData = z.infer<typeof stabilinnatorFormSchema>;

export const defaultStabilinnatorFormValues: StabilinnatorFormData = {
  input_file: "",
  analysis_type: "both",
  theme: "bvbrc",
  output_path: "",
  output_file: "",
};
