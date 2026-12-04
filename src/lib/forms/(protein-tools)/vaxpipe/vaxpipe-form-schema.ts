import { z } from "zod";

export const variantValues = ["esm", "pmpnn", "indes"] as const;
export const variantSchema = z.enum(variantValues);
export type Variant = z.infer<typeof variantSchema>;

/** Labels and descriptions are the legacy UI's live wording; the values are the backend's branch ids. */
export const variantOptions: readonly {
  value: Variant;
  label: string;
  description: string;
}[] = [
  {
    value: "esm",
    label: "ESM",
    description: "ESM2-650M substitution probabilities, sampled inside Rosetta.",
  },
  {
    value: "pmpnn",
    label: "ProteinMPNN",
    description: "ProteinMPNN sequence probabilities, sampled inside Rosetta.",
  },
  {
    value: "indes",
    label: "Interface design",
    description: "Symmetric Rosetta interface design.",
  },
];

export const mutationListModeSchema = z.enum(["per_mutation", "batched"]);
export const controlModeSchema = z.enum(["per_mutation", "once_per_run"]);

// Ranges are the legacy UI's limits, not backend limits; confirm with the app spec (G1).
export const iterationsRange = { min: 1, max: 500 } as const;
export const mutationsRange = { min: 1, max: 50 } as const;
export const nstructRange = { min: 1, max: 100 } as const;

function boundedInt(label: string, range: { min: number; max: number }) {
  const message = `${label} must be a whole number between ${String(range.min)} and ${String(range.max)}`;
  return z
    .number({ error: message })
    .int(message)
    .min(range.min, message)
    .max(range.max, message);
}

const seedSchema = z
  .number({ error: "Seed must be a whole number" })
  .int("Seed must be a whole number")
  .min(0, "Seed must be 0 or greater");

// Length caps keep the submit route from forwarding an unbounded string to GoWe;
// they are generous (a sample or file name, a workspace path), not backend limits.
export const maxSampleLength = 100;
const maxOutputNameLength = 255;
const maxPathLength = 1024;

export const vaxpipeFormSchema = z.object({
  structure: z
    .string()
    .trim()
    .min(1, "Select a PDB structure from your workspace")
    .max(
      maxPathLength,
      `Structure path must be at most ${String(maxPathLength)} characters`,
    ),
  sample: z
    .string()
    .trim()
    .min(1, "Sample name is required")
    .max(
      maxSampleLength,
      `Sample name must be at most ${String(maxSampleLength)} characters`,
    )
    .regex(
      /^[A-Za-z0-9._-]+$/,
      "Sample name can only use letters, digits, '.', '_' and '-'",
    )
    .refine((value) => !/^\.+$/.test(value), {
      error: "Sample name cannot be only dots",
    }),
  variants: z
    .array(variantSchema)
    .min(1, "Select at least one design method")
    .max(variantValues.length, "Select each design method at most once")
    .refine((methods) => new Set(methods).size === methods.length, {
      error: "Select each design method at most once",
    }),
  iterations: boundedInt("Iterations", iterationsRange),
  mutations: boundedInt("Mutations", mutationsRange),
  nstruct: boundedInt("Structures per mutation", nstructRange),
  relax_seed: seedSchema,
  seed_offset: seedSchema,
  control_seed: seedSchema,
  mutation_list_mode: mutationListModeSchema,
  control_mode: controlModeSchema,
  // UI-only acknowledgement (ADR 0011); never sent to the backend.
  rosetta_license_ack: z.boolean().refine((value) => value, {
    error: "Acknowledge the Rosetta academic licence to submit",
  }),
  output_path: z
    .string()
    .trim()
    .min(1, "Output folder is required")
    .max(
      maxPathLength,
      `Output folder path must be at most ${String(maxPathLength)} characters`,
    ),
  output_file: z
    .string()
    .trim()
    .min(1, "Output name is required")
    .max(
      maxOutputNameLength,
      `Output name must be at most ${String(maxOutputNameLength)} characters`,
    )
    .refine((value) => !value.includes("/"), {
      error: 'Output name cannot contain "/"',
    })
    // The name becomes the last segment of a `ws://` location GoWe reads as a
    // URI, where these characters start a query or fragment or an escape.
    .refine((value) => !/[#?%]/.test(value), {
      error: "Output name cannot contain #, ? or %",
    })
    .refine((value) => !value.startsWith("."), {
      error:
        'Output name cannot start with "." (the app already adds a leading dot to its result folder)',
    }),
});

export type VaxpipeFormData = z.infer<typeof vaxpipeFormSchema>;

/**
 * What the submit route accepts: the form without its UI-only licence tick,
 * plus the chain the payload always carries (only chain A works end to end).
 */
export const vaxpipeSubmitSchema = vaxpipeFormSchema
  .omit({ rosetta_license_ack: true })
  .extend({ chain: z.literal("A") });

export type VaxpipeRunParams = z.infer<typeof vaxpipeSubmitSchema>;

export const defaultVaxpipeFormValues: VaxpipeFormData = {
  structure: "",
  sample: "",
  variants: [...variantValues],
  iterations: 200,
  mutations: 20,
  nstruct: 20,
  relax_seed: 1,
  seed_offset: 0,
  control_seed: 1,
  mutation_list_mode: "per_mutation",
  control_mode: "per_mutation",
  rosetta_license_ack: false,
  output_path: "",
  output_file: "",
};
