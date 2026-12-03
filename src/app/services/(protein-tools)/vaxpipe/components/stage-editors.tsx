import { RotateCcw } from "lucide-react";

import { ServiceInput } from "@/components/services/form-ui/service-input";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Switch } from "@/components/ui/switch";
import {
  FieldErrors,
  FieldItem,
  FieldLabel,
} from "@/components/ui/tanstack-form";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import {
  defaultVaxpipeFormValues,
  iterationsRange,
  mutationsRange,
  nstructRange,
  variantOptions,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import { cn } from "@/lib/utils";

import type { VaxpipePageState } from "../use-vaxpipe-page";
import type { StageFlow } from "./use-stage-flow";
import { Attend } from "./attention";
import { StructurePreview } from "./structure-preview";
import { AdvancedField, RangeField, StepBadge } from "./vaxpipe-fields";
import {
  methodMeta,
  setField,
  StructureStatusLine,
  toggleVariant,
  useFormValues,
  useStructure,
} from "./vaxpipe-run";
import { stageInfo, stageOrder, type Stage } from "./vaxpipe-stages";

type Multiplier = "iterations" | "mutations" | "nstruct";

/** What the preview's place says until there is a structure to show. */
function previewMessage(status: ReturnType<typeof useStructure>["status"]) {
  // Not "Checking structure...": the status line under the picker says that.
  if (status === "checking") return "The preview appears once the check passes.";
  if (status === "rejected") return "No preview: this structure was rejected.";
  return "Select a PDB structure to preview it in 3D.";
}

/** PDB picker, sample name and chain note on the left; the 3D preview on the right, its place held from the start. */
function StructureEditor({ page }: { page: VaxpipePageState }) {
  const { form, structureCheck, selectStructure, markSampleEdited } = page;
  const structure = useStructure(page);
  const previewPath =
    structure.status === "ready" && structure.path ? structure.path : null;
  return (
    <div className="grid gap-6 md:grid-cols-5">
      <div className="space-y-5 md:col-span-2">
        <form.Field name="structure">
          {(field) => (
            <Attend field="structure">
              <FieldItem className="content-start">
                <FieldLabel field={field} leading="normal">
                  PDB structure
                </FieldLabel>
                <WorkspaceObjectSelector
                  id={field.name}
                  preset="pdb"
                  placeholder="Select or upload a PDB file..."
                  value={structure.path}
                  onSelectedObjectChange={selectStructure}
                  invalid={
                    structureCheck.rejection !== null ||
                    fieldErrorMessage(field) !== null
                  }
                />
                <StructureStatusLine page={page} />
                {!structure.rejection && <FieldErrors field={field} />}
              </FieldItem>
            </Attend>
          )}
        </form.Field>
        <form.Field name="sample">
          {(field) => (
            <Attend field="sample">
              <FieldItem className="content-start">
                <FieldLabel field={field} leading="normal">
                  Sample name
                </FieldLabel>
                <ServiceInput
                  id={field.name}
                  value={field.state.value}
                  onChange={(event) => {
                    markSampleEdited(event.target.value);
                    field.handleChange(event.target.value);
                  }}
                  onBlur={field.handleBlur}
                  aria-invalid={fieldErrorMessage(field) !== null || undefined}
                />
                <p className="text-sm text-muted-foreground">
                  Prefix for every output file. Filled in from the structure
                  name and the time you picked it, so each run is distinct.
                </p>
                <FieldErrors field={field} />
              </FieldItem>
            </Attend>
          )}
        </form.Field>
        <p className="text-sm text-muted-foreground">
          Designs run on chain A; chain B is the interface partner. Only have a
          sequence? Fold it with PredictStructure first, then select the
          resulting model_1.pdb.
        </p>
      </div>
      <StructurePreview
        path={previewPath}
        emptyMessage={previewMessage(structure.status)}
        className="md:col-span-3"
      />
    </div>
  );
}

/** The three methods as cards across the row: colour bar, name, what it does, switch. */
function MethodCards({ page }: { page: VaxpipePageState }) {
  const values = useFormValues(page);
  const none = values.variants.length === 0;
  return (
    <div className="space-y-4">
      <Attend field="variants" className="grid gap-4 md:grid-cols-3">
        {variantOptions.map((option) => {
          const on = values.variants.includes(option.value);
          return (
            <div
              key={option.value}
              className={cn(
                "relative overflow-hidden rounded-xl border bg-background p-4 pt-5 shadow-xs transition-colors",
                !on && "border-dashed bg-muted/50",
              )}
            >
              <span
                className={cn(
                  "absolute inset-x-0 top-0 h-1.5",
                  on ? methodMeta[option.value].dot : "bg-muted-foreground/30",
                )}
              />
              <div className="flex items-center justify-between gap-3">
                <h3
                  className={cn(
                    "text-base font-semibold",
                    !on && "text-muted-foreground",
                  )}
                >
                  {option.label}
                </h3>
                <Switch
                  checked={on}
                  onCheckedChange={() => {
                    toggleVariant(page, values.variants, option.value);
                  }}
                  aria-label={option.label}
                  aria-invalid={none || undefined}
                />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {option.description}
              </p>
            </div>
          );
        })}
      </Attend>
      {none && (
        <p className="text-sm text-destructive">
          Select at least one design method
        </p>
      )}
      {values.variants.length === 1 && (
        <p className="text-sm text-warning">
          One method gives nothing to cross-check.
        </p>
      )}
    </div>
  );
}

/** A small "reset" link beside a multiplier's range text, shown only once the number has moved. */
function ResetToReference({
  page,
  name,
}: {
  page: VaxpipePageState;
  name: Multiplier;
}) {
  const values = useFormValues(page);
  const fallback = defaultVaxpipeFormValues[name];
  if (values[name] === fallback) return null;
  return (
    <button
      type="button"
      onClick={() => {
        setField(page, name, fallback);
      }}
      title="Back to the reference value"
      className="flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <RotateCcw className="size-3" />
      Reset to {fallback}
    </button>
  );
}

/**
 * The editors for the four stages that have them (the fifth, review & launch,
 * is `ReviewStep`), laid out in one or two rows across the full width so a step
 * never stands taller than it needs to.
 */
export function StageEditor({
  flow,
  stage,
}: {
  flow: StageFlow;
  stage: Exclude<Stage, "output">;
}) {
  const { page, resetCount } = flow;
  switch (stage) {
    case "input":
      return <StructureEditor page={page} />;
    case "sample":
      return (
        <div className="space-y-5">
          <MethodCards page={page} />
          <div className="grid gap-6 md:grid-cols-12">
            <div className="md:col-span-8">
              <RangeField
                page={page}
                name="iterations"
                label="Iterations"
                min={iterationsRange.min}
                max={iterationsRange.max}
                hint="Design samples drawn per method."
                aside={<ResetToReference page={page} name="iterations" />}
                resetCount={resetCount}
              />
            </div>
            <div className="md:col-span-4">
              <AdvancedField
                page={page}
                name="seed_offset"
                resetCount={resetCount}
              />
            </div>
          </div>
        </div>
      );
    case "consensus":
      return (
        <div className="grid gap-6 md:grid-cols-12">
          <div className="md:col-span-7">
            <RangeField
              page={page}
              name="mutations"
              label="Mutations"
              min={mutationsRange.min}
              max={mutationsRange.max}
              hint="Top substitutions per method carried into the energy stage. If this exceeds the distinct substitutions found, the run fails late."
              aside={<ResetToReference page={page} name="mutations" />}
              resetCount={resetCount}
            />
          </div>
          <div className="space-y-2 md:col-span-5">
            <AdvancedField
              page={page}
              name="mutation_list_mode"
              resetCount={resetCount}
            />
            <p className="text-sm text-muted-foreground">
              The reference mode reproduces the reference workflow exactly; the
              optimised mode differs slightly from it.
            </p>
          </div>
        </div>
      );
    case "energy":
      return (
        <div className="grid gap-6 md:grid-cols-12">
          <div className="md:col-span-12 xl:col-span-4">
            <RangeField
              page={page}
              name="nstruct"
              label="Structures per mutation"
              min={nstructRange.min}
              max={nstructRange.max}
              hint="Rosetta structures sampled behind each energy-difference distribution."
              aside={<ResetToReference page={page} name="nstruct" />}
              resetCount={resetCount}
            />
          </div>
          <div className="md:col-span-4 xl:col-span-2">
            <AdvancedField
              page={page}
              name="relax_seed"
              resetCount={resetCount}
            />
          </div>
          <div className="md:col-span-4 xl:col-span-2">
            <AdvancedField
              page={page}
              name="control_seed"
              resetCount={resetCount}
            />
          </div>
          <div className="md:col-span-4 xl:col-span-4">
            <AdvancedField
              page={page}
              name="control_mode"
              resetCount={resetCount}
            />
          </div>
        </div>
      );
  }
}

/** The navy header above the editor: step badge, title and what the step is for. */
export function InspectorHeader({ flow }: { flow: StageFlow }) {
  const { active, complete } = flow;
  const info = stageInfo[active];
  return (
    <div className="flex flex-wrap items-center gap-3 bg-primary px-6 py-2 text-primary-foreground">
      <StepBadge
        n={stageOrder.indexOf(active) + 1}
        done={complete[active]}
      />
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-6 font-semibold">{info.title}</h2>
        <p className="text-sm leading-5 text-primary-foreground/85">
          {info.blurb}
        </p>
      </div>
    </div>
  );
}
