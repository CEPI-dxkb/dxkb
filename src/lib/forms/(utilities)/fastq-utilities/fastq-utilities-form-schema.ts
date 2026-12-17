import { z } from "zod";

import {
  hasReadLibrary,
  libraryWithPlatformSchema,
  missingLibraryMessage,
  platformSchema,
  type Platform,
  platformOptions,
} from "@/lib/forms/shared-schemas";

export const pipelineActionSchema = z.enum([
  "trim",
  "paired_filter",
  "fastqc",
  "align",
  "scrub_human",
]);
export type PipelineAction = z.infer<typeof pipelineActionSchema>;

export { platformSchema, type Platform, platformOptions };

export const pipelineActionItemSchema = z.object({
  id: z.string(),
  action: pipelineActionSchema,
  label: z.string(),
  color: z.string().optional(),
});

export type PipelineActionItem = z.infer<typeof pipelineActionItemSchema>;

export const fastqUtilitiesFormSchema = z
  .object({
    paired_end_libs: z.array(libraryWithPlatformSchema).optional(),
    single_end_libs: z.array(libraryWithPlatformSchema).optional(),
    srr_ids: z.array(z.string()).optional(),

    recipe: z.array(pipelineActionSchema).min(1, "At least one pipeline action is required"),

    reference_genome_id: z.string().optional(),

    output_path: z.string().min(1, "Output folder is required"),
    output_file: z.string().min(1, "Output name is required"),
  })
  .superRefine((data, ctx) => {
    if (!hasReadLibrary(data)) {
      ctx.addIssue({
        code: "custom",
        message: missingLibraryMessage,
        path: ["paired_end_libs"],
      });
    }

    const hasAlign = data.recipe.includes("align");
    if (hasAlign && (!data.reference_genome_id || data.reference_genome_id.trim() === "")) {
      ctx.addIssue({
        code: "custom",
        message: "Target Genome is required when Align action is selected",
        path: ["reference_genome_id"],
      });
    }
  });

export type FastqUtilitiesFormData = z.infer<typeof fastqUtilitiesFormSchema>;

export const pipelineActionOptions = [
  { value: "trim", label: "Trim" },
  { value: "paired_filter", label: "Paired Filter" },
  { value: "fastqc", label: "FastQC" },
  { value: "align", label: "Align" },
  { value: "scrub_human", label: "Scrub Human" },
] as const;

export const maxPipelineActions = 5;

export const defaultFastqUtilitiesFormValues: FastqUtilitiesFormData = {
  paired_end_libs: [],
  single_end_libs: [],
  srr_ids: [],
  recipe: [],
  reference_genome_id: "",
  output_path: "",
  output_file: "",
};
