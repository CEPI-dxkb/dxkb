"use client";

import { format } from "date-fns";
import { CalendarIcon, CircleAlert, HelpCircle } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import { ChipMultiSelect } from "@/components/search/chip-multi-select";
import type { SelectOption } from "@/components/search/option-filter";
import { SearchableSelect } from "@/components/search/searchable-select";
import { ServiceCardContent, ServiceCardHeader, ServiceCardTitle } from "@/components/services/form-ui/service-card";
import { ServiceInput, ServiceTextarea } from "@/components/services/form-ui/service-input";
import { ServiceHelpLabel, ServiceLabel } from "@/components/services/form-ui/service-label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { fluHostGroups } from "@/lib/influenza-search/options";
import { maxMultiSelect, type FluSearchState } from "@/lib/influenza-search/types";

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
 * service page, so the outline's level-2 headings stay the Refine Search
 * sections'; the card is a group its title names, so a screen reader still hears
 * where a field sits. `titleAside` sits on the title's line, at its right end,
 * and wraps under the title when the card is too narrow for both (the Search
 * Type card's presets), so it costs the card no height on a wide screen.
 */
export function FluCard({
  id,
  title,
  titleAside,
  children,
}: {
  id: string;
  title: string;
  titleAside?: ReactNode;
  children: ReactNode;
}) {
  const titleId = `${id}-title`;
  const cardTitle = <ServiceCardTitle id={titleId}>{title}</ServiceCardTitle>;
  return (
    <Card role="group" aria-labelledby={titleId}>
      <ServiceCardHeader>
        {titleAside ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            {cardTitle}
            {titleAside}
          </div>
        ) : (
          cardTitle
        )}
      </ServiceCardHeader>
      <ServiceCardContent>{children}</ServiceCardContent>
    </Card>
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

/** The third column of the Data Type / Virus Type row: as tall as a chip (`h-7`) from `md`, so it centres on them. */
export function FluExcludeDeprecated({ state, onChange }: FluSectionProps) {
  return (
    <div className="flex items-center md:h-7">
      <CheckboxField
        id="flu-exclude-deprecated"
        label="Exclude deprecated"
        checked={state.excludeDeprecated}
        onCheckedChange={(checked) => {
          onChange({ excludeDeprecated: checked });
        }}
      />
    </div>
  );
}

/**
 * An info button named "<name> help": the help text opens as a tooltip on hover
 * and on keyboard focus (the button is a tab stop). The 16px icon sits in a 14px
 * box (`-my-px`), the height of the plain labels, so the fields in a row line up.
 */
export function FluHelpTip({ name, help }: { name: string; help: string }) {
  return (
    <span className="-my-px flex">
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger type="button" aria-label={`${name} help`}>
            <HelpCircle className="service-card-tooltip-icon" aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent className="max-w-sm">{help}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </span>
  );
}

/**
 * A label with its info button (`FluHelpTip`). The legacy form kept the help in
 * a tooltip on the label too; the control also reads it through its own
 * `aria-describedby` (see `FluMultiSelectField`).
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
    <ServiceHelpLabel htmlFor={htmlFor} info={<FluHelpTip name={children} help={help} />}>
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
  // A list the form fixes (the H and N subtypes) never fails, so it has nothing to retry.
  list: Pick<FluOptionList, "isLoading" | "error"> &
    Partial<Pick<FluOptionList, "retry" | "retrying">> & { options: readonly SelectOption[] };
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
        onRetry={list.retry}
        retrying={list.retrying}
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
          onRetry={options.geographicGroup.retry}
          retrying={options.geographicGroup.retrying}
          onChange={(geographicGroup) => {
            onChange({ geographicGroup });
          }}
        />
      </div>
      <FluMultiSelectField
        id="flu-country"
        label="Country"
        ariaLabel="Country (select up to 5)"
        help="Select up to 5 countries. Leave Country empty to include all countries in the selected continent, or all countries when no continent is selected. Choose United States to show the State field."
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
            onRetry={options.stateProvince.retry}
            retrying={options.stateProvince.retrying}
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
export function pickedDay(value: string): Date | undefined {
  const text = value.trim();
  const match = fullDatePattern.exec(text);
  if (!match || !isValidFluDate(text)) return undefined;
  // `new Date(50, …)` is 1950: a year below 100 only keeps its century through `setFullYear`.
  const day = new Date(2000, 0, 1);
  day.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return day;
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
      {/* The popup is rendered outside InputGroup on purpose. It is portaled,
          but React still bubbles its events through the component tree, and
          InputGroupAddon focuses the text box on any click that is not on a
          button: a click on the calendar's month or year select would move
          focus away and close the select's list the moment it opens. */}
      <Popover open={open} onOpenChange={setOpen}>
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
            <PopoverTrigger
              render={<InputGroupButton size="icon-xs" aria-label={pickerLabel ?? `Pick ${label} date`} />}
            >
              <CalendarIcon aria-hidden="true" />
            </PopoverTrigger>
          </InputGroupAddon>
        </InputGroup>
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
      {invalid && (
        <p id={hintId} className="text-xs text-destructive">
          Enter YYYY, YYYY-MM, or YYYY-MM-DD
        </p>
      )}
    </div>
  );
}

const fullCollectionDateLabel = "Full collection dates only (YYYY-MM-DD)";

/**
 * The date row: From, To, Season and the full-dates checkbox as its fourth
 * column. The checkbox item has no label above it, so from `sm` it is pushed
 * down by a label's height and its gap (14px + 8px, `sm:pt-5.5`) and its box is
 * as tall as an input (`sm:h-8`): it stays level with the inputs even when an
 * invalid date adds its hint under them. The visible label is shortened to fit
 * the column; the rest of the wording follows it as screen-reader text, so the
 * accessible name starts with what is shown, and the title holds the full text.
 */
export function FluCollectionFields({ state, onChange, options }: FluOptionSectionProps) {
  return (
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
          onRetry={options.season.retry}
          retrying={options.season.retrying}
          onChange={(season) => {
            onChange({ season });
          }}
        />
      </div>
      <div className="service-card-row-item sm:pt-5.5">
        <div className="flex items-center gap-2 sm:h-8">
          <Checkbox
            id="flu-full-collection-date"
            checked={state.fullCollectionDate}
            onCheckedChange={(fullCollectionDate) => {
              onChange({ fullCollectionDate });
            }}
          />
          <Label htmlFor="flu-full-collection-date" title={fullCollectionDateLabel}>
            Full dates only <span className="sr-only">(full collection dates only, YYYY-MM-DD)</span>
          </Label>
        </div>
      </div>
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
      {/* The checkbox item has no label above it: stretched to the row's height and pinned to its bottom (`justify-end`), its box is as tall as an input (`sm:h-8`), so the checkbox centres on the inputs beside it; stacked, it is only as tall as the checkbox. */}
      {visibility.completeGenome && (
        <div className="service-card-row-item justify-end self-stretch">
          <div className="flex items-center sm:h-8">
            <CheckboxField
              id="flu-complete-genome"
              label="Complete genome only"
              checked={state.completeGenome}
              onCheckedChange={(completeGenome) => {
                onChange({ completeGenome });
              }}
            />
          </div>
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

/**
 * Why Search did not run: every message from `buildInfluenzaSearch`, as written.
 * The page focuses it (`ref`, `tabIndex={-1}`) after a failed Search, the error
 * summary pattern, so the user is taken to it from the pinned Search button.
 */
export function FluSearchErrors({ errors, ref }: { errors: readonly string[]; ref?: Ref<HTMLDivElement> }) {
  if (errors.length === 0) return null;
  return (
    <Alert ref={ref} tabIndex={-1} variant="destructive">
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
