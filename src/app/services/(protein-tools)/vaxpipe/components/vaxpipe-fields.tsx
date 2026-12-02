import { Check, Rocket } from "lucide-react";

import { ServiceNumberInput } from "@/components/services/form-ui/service-number-input";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import OutputFolder from "@/components/services/output-folder";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldErrorMessage } from "@/components/ui/field-error-message";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  controlModeSchema,
  mutationListModeSchema,
  vaxpipeFormSchema,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import {
  controlModeOptions,
  mutationListModeOptions,
  numberForInput,
  numberFromInput,
  seedFields,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-utils";
import { cn } from "@/lib/utils";

import type { VaxpipePageState } from "../use-vaxpipe-page";
import { Attend } from "./attention";
import { setField, useFormValues } from "./vaxpipe-run";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Labelled slider + number box bound to one numeric form field. */
export function RangeField({
  page,
  name,
  label,
  min,
  max,
  hint,
  aside,
  resetCount,
}: {
  page: VaxpipePageState;
  name: "iterations" | "mutations" | "nstruct";
  label: string;
  min: number;
  max: number;
  hint?: string;
  /** Sits beside the range text in the label row (e.g. a reset link). */
  aside?: React.ReactNode;
  resetCount: number;
}) {
  const values = useFormValues(page);
  const value = values[name];
  const invalid = Number.isNaN(value) || value < min || value > max;
  return (
    <Attend field={name} className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <Label htmlFor={`range-${name}`} leading="normal">
          {label}
        </Label>
        <div className="flex items-baseline gap-3">
          {aside}
          <span className="text-xs text-muted-foreground tabular-nums">
            {min}–{max}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <Slider
          aria-label={label}
          min={min}
          max={max}
          step={1}
          value={Number.isNaN(value) ? min : clamp(value, min, max)}
          onValueChange={(next) => {
            setField(page, name, typeof next === "number" ? next : next[0]);
          }}
        />
        <div className="w-28 shrink-0">
          <ServiceNumberInput
            key={`${name}-${String(resetCount)}`}
            id={`range-${name}`}
            value={numberForInput(value)}
            min={min}
            max={max}
            stepper={1}
            inputMode="numeric"
            onValueChange={(next) => {
              setField(page, name, numberFromInput(next));
            }}
            // The number box clamps an out-of-range value when it loses focus unless it is
            // given its own handler. The number must stay as typed, with its message.
            onBlur={() => undefined}
            aria-invalid={invalid || undefined}
          />
        </div>
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {invalid && (
        <p className="text-sm text-destructive">
          {label} must be a whole number between {min} and {max}
        </p>
      )}
    </Attend>
  );
}

type AdvancedName =
  | (typeof seedFields)[number]["name"]
  | "mutation_list_mode"
  | "control_mode";

/** One of the five advanced fields, so the layout can place them wherever it wants. */
export function AdvancedField({
  page,
  name,
  resetCount,
}: {
  page: VaxpipePageState;
  name: AdvancedName;
  resetCount: number;
}) {
  const values = useFormValues(page);
  const seed = seedFields.find((field) => field.name === name);
  if (seed) {
    // An emptied box is NaN, which the schema rejects: say so, as `RangeField` does.
    const message = vaxpipeFormSchema.shape[seed.name].safeParse(
      values[seed.name],
    ).error?.issues[0]?.message;
    return (
      <Attend field={seed.name} className="space-y-2">
        <Label htmlFor={`adv-${name}`} leading="normal">
          {seed.label}
        </Label>
        <ServiceNumberInput
          key={`${name}-${String(resetCount)}`}
          id={`adv-${name}`}
          value={numberForInput(values[seed.name])}
          min={0}
          stepper={1}
          inputMode="numeric"
          onValueChange={(next) => {
            setField(page, seed.name, numberFromInput(next));
          }}
          aria-invalid={message ? true : undefined}
        />
        {message && <p className="text-sm text-destructive">{message}</p>}
      </Attend>
    );
  }
  const isList = name === "mutation_list_mode";
  const options: readonly { value: string; label: string }[] = isList
    ? mutationListModeOptions
    : controlModeOptions;
  const value = isList ? values.mutation_list_mode : values.control_mode;
  const label = isList ? "Mutation list mode" : "Control mode";
  return (
    <div className="space-y-2">
      <Label htmlFor={`adv-${name}`} leading="normal">
        {label}
      </Label>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (isList) {
            const parsed = mutationListModeSchema.safeParse(next);
            if (parsed.success) setField(page, "mutation_list_mode", parsed.data);
          } else {
            const parsed = controlModeSchema.safeParse(next);
            if (parsed.success) setField(page, "control_mode", parsed.data);
          }
        }}
      >
        <ServiceSelectTrigger id={`adv-${name}`} aria-label={label}>
          <SelectValue />
        </ServiceSelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

/** Output folder and name, with the schema's messages once a field has been touched. */
export function OutputFields({ page }: { page: VaxpipePageState }) {
  const { form, outputPath, setIsOutputNameValid, setIsCheckingOutputName } =
    page;
  return (
    <div className="space-y-5">
      <form.Field name="output_path">
        {(field) => (
          <Attend field="output_path">
            <FieldItem className="w-full">
              <OutputFolder
                required
                value={field.state.value}
                onChange={(value) => {
                  field.handleChange(value);
                }}
                invalid={fieldErrorMessage(field) !== null}
              />
              <FieldErrors field={field} />
            </FieldItem>
          </Attend>
        )}
      </form.Field>
      <form.Field name="output_file">
        {(field) => (
          <Attend field="output_file">
            <FieldItem className="w-full">
              <OutputFolder
                variant="name"
                reserveStatusLine
                required
                value={field.state.value}
                onChange={(value) => {
                  field.handleChange(value);
                }}
                outputFolderPath={outputPath}
                onValidationChange={setIsOutputNameValid}
                onValidatingChange={setIsCheckingOutputName}
                invalid={fieldErrorMessage(field) !== null}
              />
              <FieldErrors field={field} />
            </FieldItem>
          </Attend>
        )}
      </form.Field>
    </div>
  );
}

export function LicenceField({ page }: { page: VaxpipePageState }) {
  return (
    <page.form.Field name="rosetta_license_ack">
      {(field) => (
        <Attend field="licence">
        <FieldItem>
          <div className="flex items-start gap-2">
            <Checkbox
              id={field.name}
              checked={field.state.value}
              onCheckedChange={(checked) => {
                field.handleChange(checked);
              }}
              aria-invalid={fieldErrorMessage(field) !== null || undefined}
            />
            <Label
              htmlFor={field.name}
              leading="normal"
              className="cursor-pointer"
            >
              I acknowledge that this pipeline runs Rosetta under a
              RosettaCommons academic licence. The image is not distributed;
              the software is reached as a service.
            </Label>
          </div>
          <FieldErrors field={field} />
        </FieldItem>
        </Attend>
      )}
    </page.form.Field>
  );
}

/** The orange call to action the rest of DXKB uses for its primary step: the footer's Submit on the last step. */
export function SubmitButton({
  ready,
  submitting,
  onClick,
  className,
}: {
  ready: boolean;
  submitting: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="cta"
      className={className}
      disabled={!ready}
      onClick={onClick}
    >
      {submitting ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <Rocket data-icon="inline-start" />
      )}
      Submit mutations
    </Button>
  );
}

/** Orange step pill (the "Basic Search" look); green once the step is done. */
export function StepBadge({
  n,
  done,
  className,
}: {
  n: number;
  done?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold shadow-xs",
        done
          ? "bg-success text-background"
          : "bg-secondary text-secondary-foreground",
        className,
      )}
    >
      {done ? <Check className="size-4" aria-label="complete" /> : n}
    </span>
  );
}

/** Chains of a homo-oligomer drawn as a ring; chain A (designed) and B (interface partner) are labelled. */
export function OligomerRing({
  chains,
  className,
}: {
  chains: number | null;
  className?: string;
}) {
  const known = chains !== null;
  const count = Math.min(Math.max(chains ?? 2, 2), 12);
  const radius = count === 2 ? 17 : 31;
  const bead = count === 2 ? 14 : Math.min(15, (Math.PI * radius) / count - 1.5);
  const beads = Array.from({ length: count }, (_, index) => {
    const angle =
      -Math.PI / 2 +
      (index / count) * Math.PI * 2 +
      (count === 2 ? Math.PI / 2 : 0);
    return {
      index,
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
    };
  });
  return (
    <svg
      viewBox="0 0 100 100"
      role="img"
      aria-label={
        known ? `${String(chains)} chains in a ring` : "No structure selected"
      }
      className={cn("shrink-0", className)}
    >
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        strokeWidth="1"
        strokeDasharray="2 3"
        className="stroke-border"
      />
      {beads.map((position) => {
        const isA = position.index === 0;
        const isB = position.index === 1;
        return (
          <g key={position.index}>
            <circle
              cx={position.x}
              cy={position.y}
              r={bead}
              strokeWidth={known ? 0 : 1}
              strokeDasharray={known ? undefined : "2 2"}
              className={cn(
                !known && "fill-transparent stroke-muted-foreground",
                known && isA && "fill-primary",
                known && isB && "fill-secondary",
                known && !isA && !isB && "fill-muted-foreground/40",
              )}
            />
            {known && (isA || isB) && (
              <text
                x={position.x}
                y={position.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={bead > 9 ? 10 : 8}
                fontWeight={700}
                className={
                  isA ? "fill-primary-foreground" : "fill-secondary-foreground"
                }
              >
                {isA ? "A" : "B"}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
