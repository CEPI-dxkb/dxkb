// Typing: Plan A (one constrained `asAssemblyParamsForm` adapter with a single cast); lint- and typecheck-clean, so no controlled bindings.
import { useId } from "react";
import type { ReactFormExtendedApi } from "@tanstack/react-form";
import { ChevronDown } from "lucide-react";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import {
  ServiceCollapsible,
  ServiceCollapsibleContent,
  ServiceCollapsibleTrigger,
} from "@/components/services/form-ui/service-collapsible";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceNumberInput } from "@/components/services/form-ui/service-number-input";
import { ServiceRequiredLabel } from "@/components/services/form-ui/service-required-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import {
  genomeAssemblyGenomeParameters,
  genomeAssemblyPolishing,
  genomeAssemblyReadProcessing,
  genomeAssemblyThresholds,
} from "@/lib/services/info/genome-assembly";
import {
  calculateGenomeSize,
  genomeSizeUnitOptions,
  type AssemblyAdvancedValues,
} from "@/lib/forms/assembly-params";
import type { ServiceInfoPopup } from "@/types/services";
import type { AssemblyAction, AssemblyUiState } from "./assembly-ui-state";

/**
 * The fields the shared assembly components read and write. `max_bases` and `debug` are optional
 * because only Mobile Element Detection has them; Genome Assembly never renders those fields.
 */
export type AssemblyParamsValues = AssemblyAdvancedValues & {
  recipe: string;
  max_bases?: number;
  debug?: number;
};

/** A form seen through the shared assembly fields only. Obtain one with `asAssemblyParamsForm`. */
export type AssemblyParamsForm = ReactFormExtendedApi<
  AssemblyParamsValues,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  unknown
>;

/**
 * The one typed boundary between a service's own form and the shared assembly fields.
 * `ReactFormExtendedApi` is invariant in its 12 generics, so a service form is never assignable to
 * `AssemblyParamsForm`; the parameter type checks that the form's values carry every shared field with
 * the shared type, which is what makes the cast safe at runtime.
 */
export function asAssemblyParamsForm(form: {
  state: { values: AssemblyParamsValues };
}): AssemblyParamsForm {
  return form as unknown as AssemblyParamsForm;
}

export function AssemblyRecipeField({
  form,
  recipes,
}: {
  form: AssemblyParamsForm;
  recipes: readonly { value: string; label: string }[];
}) {
  return (
    <form.Field name="recipe">
      {(field) => (
        <FieldItem>
          <ServiceRequiredLabel>Assembly Strategy</ServiceRequiredLabel>
          <Select
            items={recipes}
            value={field.state.value}
            onValueChange={(value) => {
              field.handleChange(value as string);
            }}
          >
            <ServiceSelectTrigger aria-label="Assembly strategy">
              <SelectValue placeholder="Select strategy" />
            </ServiceSelectTrigger>
            <SelectContent>
              {recipes.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldErrors field={field} />
        </FieldItem>
      )}
    </form.Field>
  );
}

const switches = [
  ["normalize", "Normalize Illumina Reads"],
  ["trim", "Trim Short Reads"],
  ["filtlong", "Filter Long Reads"],
] as const;

/**
 * Read Processing, Genome Parameters, Polishing and Thresholds in one collapsible. `showMaxBases`
 * adds "Maximum bases" to Thresholds, `thresholdsInfo` replaces its info popup, and `children`
 * (more `AssemblyAdvancedSection`s) follow Thresholds.
 */
export function AssemblyAdvancedOptions({
  form,
  state,
  dispatch,
  showMaxBases = false,
  thresholdsInfo = genomeAssemblyThresholds,
  children,
}: {
  form: AssemblyParamsForm;
  state: AssemblyUiState;
  dispatch: React.Dispatch<AssemblyAction>;
  showMaxBases?: boolean;
  thresholdsInfo?: ServiceInfoPopup;
  children?: React.ReactNode;
}) {
  const open = state.showAdvanced;
  const setOpen = (value: boolean) => {
    dispatch({ type: "set-advanced", value });
  };
  return (
    <ServiceCollapsible open={open} onOpenChange={setOpen}>
      <ServiceCollapsibleTrigger>
        Advanced Options
        <ChevronDown
          className={`size-4 transition-transform ${open ? "rotate-180 transform" : ""}`}
        />
      </ServiceCollapsibleTrigger>
      <ServiceCollapsibleContent>
        <div className="space-y-6">
          <AssemblyAdvancedSection info={genomeAssemblyReadProcessing}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {switches.map(([name, label]) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <FieldItem className="flex flex-col items-start justify-between">
                      <ServiceFieldLabel field={field}>
                        {label}
                      </ServiceFieldLabel>
                      <Switch
                        id={field.name}
                        checked={field.state.value}
                        onCheckedChange={field.handleChange}
                      />
                    </FieldItem>
                  )}
                </form.Field>
              ))}
            </div>
          </AssemblyAdvancedSection>
          <AssemblyAdvancedSection info={genomeAssemblyGenomeParameters}>
            <div className="service-card-content-grid">
              <AssemblyGenomeSizeField
                form={form}
                state={state}
                dispatch={dispatch}
              />
              <AssemblyNumberField
                form={form}
                name="target_depth"
                label="Target Genome Coverage"
                min={100}
                max={500}
                stepper={50}
              />
            </div>
          </AssemblyAdvancedSection>
          <AssemblyAdvancedSection info={genomeAssemblyPolishing}>
            <div className="service-card-content-grid">
              <AssemblyNumberField
                form={form}
                name="racon_iter"
                label="Racon Iterations"
                min={0}
                max={4}
                stepper={1}
              />
              <AssemblyNumberField
                form={form}
                name="pilon_iter"
                label="Pilon Iterations"
                min={0}
                max={4}
                stepper={1}
              />
            </div>
          </AssemblyAdvancedSection>
          <AssemblyAdvancedSection info={thresholdsInfo}>
            <div className="service-card-content-grid">
              <AssemblyNumberField
                form={form}
                name="min_contig_len"
                label="Min. contig length"
                min={100}
                max={100000}
                stepper={10}
              />
              <AssemblyNumberField
                form={form}
                name="min_contig_cov"
                label="Min. contig coverage"
                min={0}
                max={100000}
                stepper={5}
              />
              {showMaxBases ? (
                <AssemblyNumberField
                  form={form}
                  name="max_bases"
                  label="Maximum bases"
                  min={1_000_000}
                  max={100_000_000_000}
                  stepper={1_000_000_000}
                />
              ) : null}
            </div>
          </AssemblyAdvancedSection>
          {children}
        </div>
      </ServiceCollapsibleContent>
    </ServiceCollapsible>
  );
}

export function AssemblyAdvancedSection({
  info,
  children,
}: {
  info: ServiceInfoPopup;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="space-y-2">
      <div className="flex items-center gap-1">
        <span id={titleId} className="text-base font-semibold">
          {info.title}
        </span>
        <DialogInfoPopup
          title={info.title}
          description={info.description}
          sections={info.sections}
        />
      </div>
      {children}
    </div>
  );
}

export function AssemblyNumberField({
  form,
  name,
  label,
  min,
  max,
  stepper,
}: {
  form: AssemblyParamsForm;
  name:
    | "target_depth"
    | "racon_iter"
    | "pilon_iter"
    | "min_contig_len"
    | "min_contig_cov"
    | "max_bases"
    | "debug";
  label: string;
  min: number;
  max: number;
  stepper: number;
}) {
  return (
    <form.Field name={name}>
      {(field) => (
        <FieldItem>
          <ServiceFieldLabel field={field}>{label}</ServiceFieldLabel>
          <ServiceNumberInput
            id={field.name}
            aria-invalid={fieldErrorMessage(field) !== null || undefined}
            value={field.state.value}
            onValueChange={field.handleChange}
            min={min}
            max={max}
            stepper={stepper}
          />
          <FieldErrors field={field} />
        </FieldItem>
      )}
    </form.Field>
  );
}

export function AssemblyGenomeSizeField({
  form,
  state,
  dispatch,
}: {
  form: AssemblyParamsForm;
  state: AssemblyUiState;
  dispatch: React.Dispatch<AssemblyAction>;
}) {
  const megabases = state.genomeSizeUnit === "M";
  return (
    <form.Field name="genome_size">
      {(field) => (
        <FieldItem>
          <ServiceFieldLabel field={field}>
            Estimated Genome Size
          </ServiceFieldLabel>
          <div className="flex items-center gap-2">
            <ServiceNumberInput
              id={field.name}
              aria-invalid={fieldErrorMessage(field) !== null || undefined}
              value={state.expectedGenomeSize}
              onValueChange={(value) => {
                // Leave the form's bases alone: a rerun's size may not be a whole kilobase.
                if (value === state.expectedGenomeSize) return;
                dispatch({ type: "set-genome-size", value });
                field.handleChange(
                  value === undefined
                    ? undefined
                    : calculateGenomeSize(value, state.genomeSizeUnit),
                );
              }}
              min={megabases ? 1 : 100}
              max={megabases ? 10 : 10000}
              stepper={megabases ? 1 : 100}
            />
            <Select
              items={genomeSizeUnitOptions}
              value={state.genomeSizeUnit}
              onValueChange={(unit) => {
                // Base UI also reports a pick of the selected unit; that must
                // not reset the size (a rerun's may not be a whole kilobase).
                if (unit && unit !== state.genomeSizeUnit) {
                  dispatch({ type: "set-unit", unit });
                  field.handleChange(unit === "M" ? 5000000 : 500000);
                }
              }}
            >
              <ServiceSelectTrigger
                aria-label="Genome size unit"
                className="w-20"
              >
                <SelectValue />
              </ServiceSelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {genomeSizeUnitOptions.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <span aria-hidden="true">&times;</span>
          </div>
          <FieldErrors field={field} />
        </FieldItem>
      )}
    </form.Field>
  );
}
