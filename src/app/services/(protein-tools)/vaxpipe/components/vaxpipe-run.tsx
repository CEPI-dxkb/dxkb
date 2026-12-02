import { useSelector } from "@tanstack/react-store";

import { FieldErrorDetails } from "@/components/services/field-error-details";
import { Spinner } from "@/components/ui/spinner";
import {
  variantOptions,
  vaxpipeFormSchema,
  type Variant,
  type VaxpipeFormData,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import type { VaxpipePageState } from "../use-vaxpipe-page";

// ---------------------------------------------------------------- form access

export function useFormValues(page: VaxpipePageState): VaxpipeFormData {
  return useSelector(page.form.store, (state) => state.values);
}

export function setField<K extends keyof VaxpipeFormData>(
  page: VaxpipePageState,
  name: K,
  value: VaxpipeFormData[K],
) {
  // The generic key cannot be resolved against the form's deep-key types.
  page.form.setFieldValue(name, value as never);
}

export function setFields(
  page: VaxpipePageState,
  patch: Partial<VaxpipeFormData>,
) {
  for (const [name, value] of Object.entries(patch)) {
    page.form.setFieldValue(name as keyof VaxpipeFormData, value);
  }
}

export function num(value: number): string {
  return Number.isNaN(value) ? "—" : String(value);
}

// -------------------------------------------------------------------- methods

/** One color per design method, so a method reads the same everywhere on the page. */
export const methodMeta: Record<
  Variant,
  { short: string; dot: string; stroke: string }
> = {
  esm: { short: "ESM", dot: "bg-chart-1", stroke: "stroke-chart-1" },
  pmpnn: {
    short: "ProteinMPNN",
    dot: "bg-chart-2",
    stroke: "stroke-chart-2",
  },
  indes: {
    short: "Interface design",
    dot: "bg-chart-3",
    stroke: "stroke-chart-3",
  },
};

export function toggleVariant(
  page: VaxpipePageState,
  current: readonly Variant[],
  variant: Variant,
) {
  const next = current.includes(variant)
    ? current.filter((entry) => entry !== variant)
    : [...current, variant];
  // Same order the submission uses; `sortVariants` is applied again on submit.
  setField(
    page,
    "variants",
    variantOptions
      .map((option) => option.value)
      .filter((value) => next.includes(value)),
  );
}

// -------------------------------------------------------------------- presets

/** Only "Reference" is the documented default; Scout and Deep are sensible smaller and larger runs. */
export const presets = [
  {
    id: "scout",
    name: "Scout",
    blurb: "A quick look at which positions the methods agree on.",
    iterations: 50,
    mutations: 10,
    nstruct: 5,
  },
  {
    id: "reference",
    name: "Reference",
    blurb: "The reference workflow. Reproduces published runs exactly.",
    iterations: 200,
    mutations: 20,
    nstruct: 20,
  },
  {
    id: "deep",
    name: "Deep",
    blurb: "More samples and more candidates, for a final shortlist.",
    iterations: 500,
    mutations: 50,
    nstruct: 50,
  },
] as const;

function activePreset(values: VaxpipeFormData) {
  return presets.find(
    (preset) =>
      preset.iterations === values.iterations &&
      preset.mutations === values.mutations &&
      preset.nstruct === values.nstruct,
  );
}

// ------------------------------------------------------------------ structure

interface StructureFacts {
  chains: number;
  residues: number;
}

/** Reads "2 chains · 45 residues each · 100% identical", the line the structure check produces. */
function parseStructureSummary(summary: string | null): StructureFacts | null {
  const match = summary
    ? /^(\d+) chains · (\d+) residues each · (\d+)% identical$/.exec(summary)
    : null;
  if (!match) return null;
  return { chains: Number(match[1]), residues: Number(match[2]) };
}

export function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

type StructureStatus = "empty" | "checking" | "rejected" | "ready";

export function useStructure(page: VaxpipePageState) {
  const values = useFormValues(page);
  const { structureCheck } = page;
  const status: StructureStatus = structureCheck.rejection
    ? "rejected"
    : structureCheck.isValidating
      ? "checking"
      : values.structure
        ? "ready"
        : "empty";
  return {
    status,
    path: structureCheck.state?.path ?? values.structure,
    facts: parseStructureSummary(page.structureSummary),
    rejection: structureCheck.rejection,
  };
}

/** The structure's check result: "Checking structure...", the chain facts, or why it was rejected. */
export function StructureStatusLine({ page }: { page: VaxpipePageState }) {
  const structure = useStructure(page);
  return (
    <div aria-live="polite" className="text-sm">
      {structure.status === "checking" && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Spinner className="size-4" />
          <span>Checking structure...</span>
        </div>
      )}
      {structure.status === "ready" && page.structureSummary && (
        <p className="text-muted-foreground">{page.structureSummary}</p>
      )}
      {structure.rejection && (
        <FieldErrorDetails
          summary={structure.rejection.title}
          details={structure.rejection.message}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ readiness

function useReadiness(page: VaxpipePageState) {
  const values = useFormValues(page);
  const structure = useStructure(page);
  const failing = new Set(
    vaxpipeFormSchema
      .safeParse(values)
      .error?.issues.map((issue) => String(issue.path[0])) ?? [],
  );
  // In order: structure, methods, run size, output, licence.
  const items = [
    structure.status === "ready" && !failing.has("sample"),
    !failing.has("variants"),
    !["iterations", "mutations", "nstruct"].some((name) => failing.has(name)),
    !failing.has("output_path") && !failing.has("output_file"),
    !failing.has("rosetta_license_ack"),
  ] as const;
  // `canSubmit` is true before the form has validated once, so every item must pass too.
  const ready = items.every(Boolean) && !page.isSubmitDisabled;
  return { items, ready };
}

/** Everything the page reads about the run, derived once. */
export function useRun(page: VaxpipePageState) {
  const values = useFormValues(page);
  const structure = useStructure(page);
  const readiness = useReadiness(page);
  return {
    values,
    structure,
    readiness,
    counts: page.jobCounts,
    branches: values.variants.length,
    preset: activePreset(values),
  };
}

export type Run = ReturnType<typeof useRun>;
