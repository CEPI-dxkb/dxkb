import { normalizeToArray } from "@/lib/rerun-utility";

import {
  controlModeSchema,
  iterationsRange,
  maxSampleLength,
  mutationListModeSchema,
  mutationsRange,
  nstructRange,
  variantSchema,
  variantValues,
  type Variant,
  type VaxpipeFormData,
} from "./vaxpipe-form-schema";
import { lastSegment } from "@/lib/services/workspace/path-utils";

/** Only chain A works end to end on the backend, so the form does not expose it. */
export const vaxpipeChain = "A";

/** The backend orders its per-branch outputs by `esm, pmpnn, indes`, so the selection is always sent in that order, whatever order the boxes were ticked in. */
export function sortVariants(variants: readonly Variant[]): Variant[] {
  return variantValues.filter((variant) => variants.includes(variant));
}

function inRange(value: number, range: { min: number; max: number }) {
  return Number.isInteger(value) && value >= range.min && value <= range.max;
}

/**
 * Run size as counts, never a time estimate: sampling jobs = iterations x branches; design and
 * control models = mutations x branches x 2 x nstruct. Null while an input is invalid or no
 * method is ticked, so the page shows a dash.
 */
export function vaxpipeJobCounts(
  data: Pick<VaxpipeFormData, "variants" | "iterations" | "mutations" | "nstruct">,
): { samplingJobs: number; designModels: number } | null {
  // Counted after the same dedupe the submission applies, so the read-out matches what is sent.
  const branches = sortVariants(data.variants).length;
  if (
    branches === 0 ||
    !inRange(data.iterations, iterationsRange) ||
    !inRange(data.mutations, mutationsRange) ||
    !inRange(data.nstruct, nstructRange)
  ) {
    return null;
  }
  return {
    samplingJobs: data.iterations * branches,
    designModels: data.mutations * branches * 2 * data.nstruct,
  };
}

/**
 * The note beside the design + control model count, the reference-mode figure (one control per
 * sample). A shared control runs fewer models by an amount only the backend knows, so the page
 * labels the figure instead of guessing; null in reference mode.
 */
export function modelCountNote(
  controlMode: VaxpipeFormData["control_mode"],
): string | null {
  return controlMode === "per_mutation"
    ? null
    : "reference-mode count; fewer with one shared control";
}

/** The advanced seed fields, in display order. */
export const seedFields = [
  { name: "relax_seed", label: "Relax seed" },
  { name: "seed_offset", label: "Seed offset" },
  { name: "control_seed", label: "Control seed" },
] as const;

export const mutationListModeOptions = [
  { value: "per_mutation", label: "One task per mutation (reference)" },
  { value: "batched", label: "Batched (optimised)" },
] as const;

export const controlModeOptions = [
  { value: "per_mutation", label: "Control per mutation (reference)" },
  { value: "once_per_run", label: "One shared control (optimised)" },
] as const;

// An emptied number box is stored as NaN, so the field shows its range message and blocks Submit;
// the box gets `undefined` for NaN to stay empty. Each input's `onBlur` replaces the number
// input's clamp-to-range, so an out-of-range value stays beside its message instead of being rewritten.
export function numberFromInput(value: number | undefined): number {
  return value ?? Number.NaN;
}

export function numberForInput(value: number): number | undefined {
  return Number.isNaN(value) ? undefined : value;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/** `20261203-110527`: the local date and time to the second, in characters a sample name allows. */
export function sampleTimestamp(now: Date): string {
  const date = `${String(now.getFullYear())}${twoDigits(now.getMonth() + 1)}${twoDigits(now.getDate())}`;
  const time = `${twoDigits(now.getHours())}${twoDigits(now.getMinutes())}${twoDigits(now.getSeconds())}`;
  return `${date}-${time}`;
}

/**
 * The default sample name for a picked structure: its file name without the extension and a
 * date-and-time stamp, so two runs of one structure never share a name unless the user types one.
 * The file name is cut to leave room for the stamp within the schema's length cap.
 */
export function deriveSampleName(path: string, now: Date = new Date()): string {
  const fileName = lastSegment(path);
  const stamp = sampleTimestamp(now);
  const base = fileName
    .replace(/\.(pdb|ent)$/i, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .slice(0, maxSampleLength - stamp.length - 1);
  return base === "" ? stamp : `${base}_${stamp}`;
}

export function transformVaxpipeParams(
  data: VaxpipeFormData,
): Record<string, unknown> {
  return {
    structure: data.structure.trim(),
    sample: data.sample.trim(),
    variants: sortVariants(data.variants),
    iterations: data.iterations,
    mutations: data.mutations,
    nstruct: data.nstruct,
    chain: vaxpipeChain,
    relax_seed: data.relax_seed,
    seed_offset: data.seed_offset,
    control_seed: data.control_seed,
    mutation_list_mode: data.mutation_list_mode,
    control_mode: data.control_mode,
    output_path: data.output_path.trim(),
    output_file: data.output_file.trim(),
  };
}

function rerunInt(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : undefined;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Form values recovered from a past job's parameters; anything unrecognised is left at its default. */
export function vaxpipeRerunValues(
  rerun: Record<string, unknown>,
): Partial<VaxpipeFormData> {
  const values: Partial<VaxpipeFormData> = {};

  if (rerun.variants != null) {
    const variants = normalizeToArray<unknown>(rerun.variants).flatMap(
      (variant) => {
        const parsed = variantSchema.safeParse(variant);
        return parsed.success ? [parsed.data] : [];
      },
    );
    if (variants.length > 0) values.variants = sortVariants(variants);
  }

  for (const key of [
    "iterations",
    "mutations",
    "nstruct",
    "relax_seed",
    "seed_offset",
    "control_seed",
  ] as const) {
    const parsed = rerunInt(rerun[key]);
    if (parsed !== undefined) values[key] = parsed;
  }

  const listMode = mutationListModeSchema.safeParse(rerun.mutation_list_mode);
  if (listMode.success) values.mutation_list_mode = listMode.data;
  const controlMode = controlModeSchema.safeParse(rerun.control_mode);
  if (controlMode.success) values.control_mode = controlMode.data;

  return values;
}
