"use client";

import { format } from "date-fns";
import { CalendarIcon, CircleAlert, HelpCircle } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ChipMultiSelect } from "@/components/search/chip-multi-select";
import type { SelectOption } from "@/components/search/option-filter";
import { SearchableSelect } from "@/components/search/searchable-select";
import {
  ServiceCardContent,
  ServiceCardDescription,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceInput, ServiceTextarea } from "@/components/services/form-ui/service-input";
import { ServiceHelpLabel, ServiceLabel } from "@/components/services/form-ui/service-label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FieldItem } from "@/components/ui/tanstack-form";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isValidFluDate } from "@/lib/influenza-search/dates";
import type { FluFieldVisibility } from "@/lib/influenza-search/normalize";
import type { FluOptionList, FluOptions } from "@/lib/influenza-search/option-lists";
import { fluHostGroups, fluPresets, fluVirusTypeLabels, type FluPreset } from "@/lib/influenza-search/options";
import {
  fluVirusTypes,
  maxMultiSelect,
  type FluDataType,
  type FluSearchState,
  type FluVirusType,
} from "@/lib/influenza-search/types";

/** Every edit goes through `applyFluChange`, so a section only says what changed. */
export type FluChange = (patch: Partial<FluSearchState>) => void;

export interface FluSectionProps {
  state: FluSearchState;
  onChange: FluChange;
}

export interface FluOptionSectionProps extends FluSectionProps {
  options: FluOptions;
  visibility: FluFieldVisibility;
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/**
 * One of the form's cards, built like a service form's (`ServiceCardHeader`,
 * `ServiceCardTitle`, `ServiceCardContent`). The title is a `div`, as on every
 * service page, so the outline's level-2 headings stay the collapsible sections';
 * the card is a group its title names, so a screen reader still hears where a
 * field sits.
 */
export function FluCard({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const titleId = `${id}-title`;
  return (
    <Card role="group" aria-labelledby={titleId}>
      <ServiceCardHeader>
        <ServiceCardTitle id={titleId}>{title}</ServiceCardTitle>
        {description && <ServiceCardDescription>{description}</ServiceCardDescription>}
      </ServiceCardHeader>
      <ServiceCardContent>{children}</ServiceCardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Chip groups
// ---------------------------------------------------------------------------

interface ChipItem {
  key: string;
  label: string;
  pressed: boolean;
  onPress: () => void;
}

/** A row of toggle chips named by the label above it. */
function ChipGroup({
  id,
  label,
  hint,
  items,
}: {
  id: string;
  label: string;
  hint?: string;
  items: readonly ChipItem[];
}) {
  const labelId = `${id}-label`;
  return (
    <div className="service-card-row-item">
      <span id={labelId} className="service-card-label">
        {label}
        {hint && <span className="font-normal text-muted-foreground">{` ${hint}`}</span>}
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Button
            key={item.key}
            type="button"
            size="sm"
            variant={item.pressed ? "field-active" : "field"}
            aria-pressed={item.pressed}
            onClick={item.onPress}
          >
            {item.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The legacy "Predefined search" chips; the page owns which one is lit. */
export function FluPresetChips({
  activePreset,
  onPick,
}: {
  activePreset: string | null;
  onPick: (preset: FluPreset) => void;
}) {
  return (
    <ChipGroup
      id="flu-preset"
      label="Predefined search"
      items={fluPresets.map((preset) => ({
        key: preset.id,
        label: preset.label,
        pressed: preset.id === activePreset,
        onPress: () => {
          onPick(preset);
        },
      }))}
    />
  );
}

/** Segment / Sequence is left out until DXKB has a sequence list to open (decision D2). */
const dataTypeChoices: readonly { value: FluDataType; label: string }[] = [
  { value: "genome", label: "Genome / Strain" },
  { value: "protein", label: "Protein" },
];

export function FluDataTypeChips({ state, onChange }: FluSectionProps) {
  return (
    <ChipGroup
      id="flu-data-type"
      label="Data Type"
      items={dataTypeChoices.map((choice) => ({
        key: choice.value,
        label: choice.label,
        pressed: state.dataType === choice.value,
        onPress: () => {
          onChange({ dataType: choice.value });
        },
      }))}
    />
  );
}

/** The selection after pressing `type`, which is not the only one selected. */
function toggledVirusTypes(selected: readonly FluVirusType[], type: FluVirusType): FluVirusType[] {
  return selected.includes(type) ? selected.filter((entry) => entry !== type) : [...selected, type];
}

export function FluVirusTypeChips({ state, onChange }: FluSectionProps) {
  return (
    <ChipGroup
      id="flu-virus-type"
      label="Virus Type"
      hint="(select one or more)"
      items={fluVirusTypes.map((type) => ({
        key: type,
        label: fluVirusTypeLabels[type],
        pressed: state.virusTypes.includes(type),
        onPress: () => {
          // The last selected type stays selected: nothing to change.
          if (state.virusTypes.length === 1 && state.virusTypes.includes(type)) return;
          onChange({ virusTypes: toggledVirusTypes(state.virusTypes, type) });
        },
      }))}
    />
  );
}

// ---------------------------------------------------------------------------
// Small fields
// ---------------------------------------------------------------------------

export function CheckboxField({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={onCheckedChange} />
      <Label htmlFor={id}>{label}</Label>
    </div>
  );
}

export function FluExcludeDeprecated({ state, onChange }: FluSectionProps) {
  return (
    <CheckboxField
      id="flu-exclude-deprecated"
      label="Exclude deprecated"
      checked={state.excludeDeprecated}
      onCheckedChange={(checked) => {
        onChange({ excludeDeprecated: checked });
      }}
    />
  );
}

/**
 * A label with an info button: the help text opens as a tooltip on hover and on
 * keyboard focus (the button is a tab stop). The legacy form kept it in a
 * tooltip on the label too; the control also reads it through its own
 * `aria-describedby` (see `FluMultiSelectField`). The 16px icon sits in a 14px
 * box (`-my-px`), the height of the plain labels, so the fields in a row line up.
 */
export function FluHelpLabel({
  htmlFor,
  help,
  children,
}: {
  htmlFor: string;
  help: string;
  children: string;
}) {
  return (
    <ServiceHelpLabel
      htmlFor={htmlFor}
      info={
        <span className="-my-px flex">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger type="button" aria-label={`${children} help`}>
                <HelpCircle className="service-card-tooltip-icon" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent className="max-w-sm">{help}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </span>
      }
    >
      {children}
    </ServiceHelpLabel>
  );
}

/**
 * A "select up to 5" field: the label with its help tooltip over a
 * `ChipMultiSelect`. `list` is one of the hook's lists, or a static list.
 */
export function FluMultiSelectField({
  id,
  label,
  ariaLabel,
  help,
  placeholder,
  value,
  list,
  onChange,
}: {
  id: string;
  label: string;
  ariaLabel: string;
  help: string;
  placeholder: string;
  value: readonly string[];
  list: Pick<FluOptionList, "isLoading" | "error"> & { options: readonly SelectOption[] };
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="service-card-row-item">
      <FluHelpLabel htmlFor={id} help={help}>
        {label}
      </FluHelpLabel>
      <ChipMultiSelect
        id={id}
        options={list.options}
        value={value}
        max={maxMultiSelect}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        helpText={help}
        isLoading={list.isLoading}
        error={list.error}
        onChange={onChange}
      />
    </div>
  );
}

const hostGroupOptions: readonly SelectOption[] = fluHostGroups.map((value) => ({ value }));

export function FluHostFields({ state, onChange, options }: FluOptionSectionProps) {
  return (
    <div className="service-card-row">
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-host-group">Host Group</ServiceLabel>
        <SearchableSelect
          id="flu-host-group"
          options={hostGroupOptions}
          value={state.hostGroup}
          placeholder="e.g. Avian, Human"
          ariaLabel="Host Group"
          onChange={(hostGroup) => {
            onChange({ hostGroup });
          }}
        />
      </div>
      <FluMultiSelectField
        id="flu-host"
        label="Host"
        ariaLabel="Host (select up to 5)"
        help="Select up to 5 hosts. If a Host Group is selected, leave Host empty to include all hosts in that group."
        placeholder="Add up to 5 hosts"
        value={state.hostName}
        list={options.hostName}
        onChange={(hostName) => {
          onChange({ hostName });
        }}
      />
    </div>
  );
}

export function FluGeographyFields({ state, onChange, options, visibility }: FluOptionSectionProps) {
  return (
    <div className="service-card-row">
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-continent">Continent</ServiceLabel>
        <SearchableSelect
          id="flu-continent"
          options={options.geographicGroup.options}
          value={state.geographicGroup}
          ariaLabel="Continent"
          isLoading={options.geographicGroup.isLoading}
          error={options.geographicGroup.error}
          onChange={(geographicGroup) => {
            onChange({ geographicGroup });
          }}
        />
      </div>
      <FluMultiSelectField
        id="flu-country"
        label="Country"
        ariaLabel="Country (select up to 5)"
        help="Select up to 5 countries. Leave Country empty to include all countries in the selected continent, or all countries when no continent is selected."
        placeholder="Add up to 5 countries"
        value={state.isolationCountry}
        list={options.isolationCountry}
        onChange={(isolationCountry) => {
          onChange({ isolationCountry });
        }}
      />
      {visibility.state && (
        <div className="service-card-row-item">
          <ServiceLabel htmlFor="flu-state">State</ServiceLabel>
          <SearchableSelect
            id="flu-state"
            options={options.stateProvince.options}
            value={state.stateProvince}
            ariaLabel="State"
            isLoading={options.stateProvince.isLoading}
            error={options.stateProvince.error}
            onChange={(stateProvince) => {
              onChange({ stateProvince });
            }}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const fullDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The calendar's selected day: only a complete, real `YYYY-MM-DD` names one. */
function pickedDay(value: string): Date | undefined {
  const text = value.trim();
  const match = fullDatePattern.exec(text);
  if (!match || !isValidFluDate(text)) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** "Enter YYYY, YYYY-MM, or YYYY-MM-DD" applies to a filled box only. */
function isInvalidDate(value: string): boolean {
  const text = value.trim();
  return text !== "" && !isValidFluDate(text);
}

/**
 * A `YYYY`, `YYYY-MM` or `YYYY-MM-DD` text box with a calendar that writes a
 * full `YYYY-MM-DD`. A malformed value is marked in place; the Search button
 * reports it too, and searches nothing while it stands.
 */
export function FluDateField({
  id,
  label,
  value,
  onChange,
  hideLabel = false,
  pickerLabel,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The label stays for screen readers only (a row of the additional criteria). */
  hideLabel?: boolean;
  /** The calendar button's name; defaults to "Pick <label> date". */
  pickerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const invalid = isInvalidDate(value);
  const picked = pickedDay(value);
  const hintId = `${id}-hint`;
  return (
    <div className="service-card-row-item">
      <ServiceLabel htmlFor={id} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </ServiceLabel>
      <InputGroup variant="filled">
        <InputGroupInput
          id={id}
          value={value}
          placeholder="YYYY-MM-DD"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? hintId : undefined}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
        <InputGroupAddon align="inline-end">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              render={<InputGroupButton size="icon-xs" aria-label={pickerLabel ?? `Pick ${label} date`} />}
            >
              <CalendarIcon aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent size="flush" className="w-auto" align="end">
              <Calendar
                mode="single"
                captionLayout="dropdown"
                selected={picked}
                defaultMonth={picked}
                onSelect={(date) => {
                  if (!date) return;
                  onChange(format(date, "yyyy-MM-dd"));
                  setOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        </InputGroupAddon>
      </InputGroup>
      {invalid && (
        <p id={hintId} className="text-xs text-destructive">
          Enter YYYY, YYYY-MM, or YYYY-MM-DD
        </p>
      )}
    </div>
  );
}

export function FluCollectionFields({ state, onChange, options }: FluOptionSectionProps) {
  return (
    <div className="space-y-4">
      <div className="service-card-row">
        <FluDateField
          id="flu-collected-from"
          label="Collected From"
          value={state.collectionDateFrom}
          onChange={(collectionDateFrom) => {
            onChange({ collectionDateFrom });
          }}
        />
        <FluDateField
          id="flu-collected-to"
          label="Collected To"
          value={state.collectionDateTo}
          onChange={(collectionDateTo) => {
            onChange({ collectionDateTo });
          }}
        />
        <div className="service-card-row-item">
          <ServiceLabel htmlFor="flu-season">Season</ServiceLabel>
          <SearchableSelect
            id="flu-season"
            options={options.season.options}
            value={state.season}
            placeholder="e.g. 57-58"
            ariaLabel="Season"
            isLoading={options.season.isLoading}
            error={options.season.error}
            onChange={(season) => {
              onChange({ season });
            }}
          />
        </div>
      </div>
      <CheckboxField
        id="flu-full-collection-date"
        label="Full collection dates only (YYYY-MM-DD)"
        checked={state.fullCollectionDate}
        onCheckedChange={(fullCollectionDate) => {
          onChange({ fullCollectionDate });
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Strain, length, accessions
// ---------------------------------------------------------------------------

export function FluStrainLengthFields({
  state,
  onChange,
  visibility,
}: FluSectionProps & { visibility: FluFieldVisibility }) {
  const lengthLabel = state.dataType === "protein" ? "Protein length (aa)" : "Genome length (bp)";
  return (
    <div className="service-card-row">
      {/* A service form's field item (grid): in the flex column of `service-card-row-item`, the input's `flex-1` would squash it below its 32px height. */}
      <FieldItem className="w-full">
        <ServiceLabel htmlFor="flu-strain-name">Strain Name</ServiceLabel>
        <ServiceInput
          id="flu-strain-name"
          value={state.strainName}
          placeholder="e.g. A/cattle/Maryland/546/2024"
          autoComplete="off"
          onChange={(event) => {
            onChange({ strainName: event.target.value });
          }}
        />
      </FieldItem>
      <div className="service-card-row-item">
        <ServiceLabel htmlFor="flu-length-from">{lengthLabel}</ServiceLabel>
        <div className="flex items-center gap-2">
          <ServiceInput
            id="flu-length-from"
            value={state.lengthFrom}
            placeholder="1600"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`${lengthLabel} from`}
            disabled={visibility.lengthDisabled}
            onChange={(event) => {
              onChange({ lengthFrom: event.target.value });
            }}
          />
          <span aria-hidden="true" className="text-sm text-muted-foreground">
            to
          </span>
          <ServiceInput
            id="flu-length-to"
            value={state.lengthTo}
            placeholder="2400"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`${lengthLabel} to`}
            disabled={visibility.lengthDisabled}
            onChange={(event) => {
              onChange({ lengthTo: event.target.value });
            }}
          />
        </div>
      </div>
      {visibility.completeGenome && (
        <div className="service-card-row-item justify-end self-stretch">
          <CheckboxField
            id="flu-complete-genome"
            label="Complete genome only"
            checked={state.completeGenome}
            onCheckedChange={(completeGenome) => {
              onChange({ completeGenome });
            }}
          />
        </div>
      )}
    </div>
  );
}

const accessionsHelp =
  "GenBank sequence accessions, separated by commas, spaces, or newlines. Version suffixes are ignored.";

export function FluAccessionsField({ state, onChange }: FluSectionProps) {
  return (
    <div className="service-card-row-item">
      <ServiceLabel htmlFor="flu-accessions">Accessions</ServiceLabel>
      <ServiceTextarea
        id="flu-accessions"
        size="compact"
        value={state.accessions}
        placeholder="e.g. CY098641, CY098642"
        title={accessionsHelp}
        aria-describedby="flu-accessions-help"
        spellCheck={false}
        onChange={(event) => {
          onChange({ accessions: event.target.value });
        }}
      />
      <span id="flu-accessions-help" className="sr-only">
        {accessionsHelp}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Search feedback
// ---------------------------------------------------------------------------

/** Why Search did not run: every message from `buildInfluenzaSearch`, as written. */
export function FluSearchErrors({ errors }: { errors: readonly string[] }) {
  if (errors.length === 0) return null;
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>This search cannot run yet</AlertTitle>
      <AlertDescription>
        <ul className="list-disc space-y-1 pl-4">
          {errors.map((error, index) => (
            // The builder can repeat a message, so the position is part of the key.
            <li key={`${String(index)}:${error}`}>{error}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
