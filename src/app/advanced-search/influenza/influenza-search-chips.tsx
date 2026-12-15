"use client";

import { Bookmark, XIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { AutocompleteItemCheck } from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import { fluPresets, fluVirusTypeLabels, type FluPreset } from "@/lib/influenza-search/options";
import { fluVirusTypes, type FluDataType, type FluVirusType } from "@/lib/influenza-search/types";

import type { FluSectionProps } from "./influenza-search-sections";

// The Search Type card's three sets of chips each select differently, and each
// reads differently at a glance:
// - Presets, zero or one: round shortcut pills; the lit one is filled
//   like a primary button (not `secondary`: violet-light paints that the card's
//   own color) and ends in an X, since pressing it again clears the form.
// - Data Type, exactly one: a radio group of choice chips, each with a radio dot.
// - Virus Type, one or more: choice chips, each with a checkbox square.

/** A row of chips named by the label above it; `role` is the row's own (group, radiogroup). */
function ChipRow({
  id,
  label,
  hint,
  role,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  role: "group" | "radiogroup";
  children: ReactNode;
}) {
  const labelId = `${id}-label`;
  return (
    <div className="service-card-row-item">
      <span id={labelId} className="service-card-label">
        {label}
        {hint && <span className="font-normal text-muted-foreground">{` ${hint}`}</span>}
      </span>
      <div role={role} aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {children}
      </div>
    </div>
  );
}

const presetLabelId = "flu-preset-label";

/**
 * The legacy "Predefined search" chips, labelled "Presets"; the page owns which
 * one is lit. They sit on the Search Type card's title line, so the label is
 * beside them rather than above, centred on the chips, and wraps with them. The
 * `mb-0!` beats `.service-card-label`'s unlayered `mb-2`, which only a label
 * above a field wants.
 */
export function FluPresetChips({
  activePreset,
  onPick,
}: {
  activePreset: string | null;
  onPick: (preset: FluPreset) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={presetLabelId} className="service-card-label mb-0!">
        Presets
      </span>
      <div role="group" aria-labelledby={presetLabelId} className="flex flex-wrap gap-2">
        {fluPresets.map((preset) => {
          const lit = preset.id === activePreset;
          return (
            <Button
              key={preset.id}
              type="button"
              size="shortcut"
              variant={lit ? "default" : "field"}
              aria-pressed={lit}
              onClick={() => {
                onPick(preset);
              }}
            >
              <Bookmark data-icon="inline-start" />
              {preset.label}
              {/* Decorative: the chip's name stays the preset's, and pressing it clears. */}
              {lit && <XIcon data-icon="inline-end" />}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

/** Segment / Sequence is left out until DXKB has a sequence list to open (decision D2). */
const dataTypeChoices: readonly { value: FluDataType; label: string }[] = [
  { value: "genome", label: "Genome / Strain" },
  { value: "protein", label: "Protein" },
];

/** The step an arrow key takes through a radio group, as in a native one. */
const radioSteps: Partial<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** A radio dot drawn like `RadioGroupItem`, lit in the link color in dark themes like the chip around it. */
function RadioDot({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      data-checked={checked || undefined}
      className="flex size-4 shrink-0 items-center justify-center rounded-full border border-muted-foreground bg-background data-checked:border-primary dark:bg-input/30 dark:data-checked:border-link"
    >
      {checked && <span className="size-2 rounded-full bg-primary dark:bg-link" />}
    </span>
  );
}

/**
 * Exactly one data type, so a radio group: Tab reaches the checked chip only,
 * and the arrow keys move the choice, as in a native radio group.
 */
export function FluDataTypeChips({ state, onChange }: FluSectionProps) {
  function moveChoice(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = radioSteps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (index + step + dataTypeChoices.length) % dataTypeChoices.length;
    onChange({ dataType: dataTypeChoices[next].value });
    const radios = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]');
    radios?.[next]?.focus();
  }

  return (
    <ChipRow id="flu-data-type" label="Data Type" role="radiogroup">
      {dataTypeChoices.map((choice, index) => {
        const checked = state.dataType === choice.value;
        return (
          <Button
            key={choice.value}
            type="button"
            size="sm"
            variant={checked ? "field-active" : "field"}
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => {
              onChange({ dataType: choice.value });
            }}
            onKeyDown={(event) => {
              moveChoice(event, index);
            }}
          >
            <RadioDot checked={checked} />
            {choice.label}
          </Button>
        );
      })}
    </ChipRow>
  );
}

/** The selection after pressing `type`, which is not the only one selected. */
function toggledVirusTypes(selected: readonly FluVirusType[], type: FluVirusType): FluVirusType[] {
  return selected.includes(type) ? selected.filter((entry) => entry !== type) : [...selected, type];
}

/** The note the only checked virus type is described by: a press on it changes nothing, and says nothing. */
const lastVirusTypeHintId = "flu-virus-type-last-hint";

/**
 * One or more virus types, so a group of checkboxes: each is a tab stop, and Space toggles it.
 * The last checked one stays checked, and a screen reader hears why when it lands on that chip.
 */
export function FluVirusTypeChips({ state, onChange }: FluSectionProps) {
  const onlyOneChecked = state.virusTypes.length === 1;
  return (
    <ChipRow id="flu-virus-type" label="Virus Type" hint="(select one or more)" role="group">
      {fluVirusTypes.map((type) => {
        const checked = state.virusTypes.includes(type);
        const last = checked && onlyOneChecked;
        return (
          <Button
            key={type}
            type="button"
            size="sm"
            variant={checked ? "field-active" : "field"}
            role="checkbox"
            aria-checked={checked}
            aria-describedby={last ? lastVirusTypeHintId : undefined}
            onClick={() => {
              // The last selected type stays selected: nothing to change.
              if (last) return;
              onChange({ virusTypes: toggledVirusTypes(state.virusTypes, type) });
            }}
          >
            <AutocompleteItemCheck checked={checked} />
            {fluVirusTypeLabels[type]}
          </Button>
        );
      })}
      {onlyOneChecked && (
        <span id={lastVirusTypeHintId} className="sr-only">
          At least one virus type stays selected.
        </span>
      )}
    </ChipRow>
  );
}
