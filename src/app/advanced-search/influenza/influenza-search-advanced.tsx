"use client";

import { Minus } from "lucide-react";
import { useEffect, useRef } from "react";

import { SearchableSelect } from "@/components/search/searchable-select";
import { ServiceAddButton } from "@/components/services/form-ui/service-add-button";
import {
  ServiceCardContent,
  ServiceCardDescription,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import { Button } from "@/components/ui/button";
import { Card, CardAction } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { fluAdvancedField, fluAdvancedFields } from "@/lib/influenza-search/advanced-fields";
import type { FluAdvancedOperator, FluAdvancedRow } from "@/lib/influenza-search/types";

import { FluDateField, type FluOptionSectionProps, type FluSectionProps } from "./influenza-search-sections";

// ---------------------------------------------------------------------------
// Additional criteria rows
// ---------------------------------------------------------------------------

const operators: readonly FluAdvancedOperator[] = ["AND", "OR", "NOT"];

const operatorItems = operators.map((operator) => ({ value: operator, label: operator }));

const fieldItems = fluAdvancedFields.map((field) => ({ value: field.name, label: field.label }));

/** The offered fields under their datafields group, in list order (the legacy list's section headers). */
const fieldGroups: readonly { name: string; fields: typeof fluAdvancedFields }[] = fluAdvancedFields.reduce<
  { name: string; fields: typeof fluAdvancedFields }[]
>((groups, field) => {
  const last = groups.at(-1);
  if (last?.name === field.group) return [...groups.slice(0, -1), { name: last.name, fields: [...last.fields, field] }];
  return [...groups, { name: field.group, fields: [field] }];
}, []);

/** A row for `column`, with the inputs its kind takes, empty. */
function rowForField(op: FluAdvancedOperator, column: string): FluAdvancedRow {
  const kind = fluAdvancedField(column)?.kind ?? "str";
  return kind === "str" ? { op, column, kind, value: "" } : { op, column, kind, from: "", to: "" };
}

/** The row a new or never-edited line stands for: the first offered field, AND, no value. */
function blankRow(): FluAdvancedRow {
  return rowForField("AND", fluAdvancedFields[0].name);
}

/** The form always shows at least one row; state holds only the rows someone has made. */
function displayedRows(rows: readonly FluAdvancedRow[]): readonly FluAdvancedRow[] {
  return rows.length > 0 ? rows : [blankRow()];
}

function isBlankRow(row: FluAdvancedRow): boolean {
  const blank = blankRow();
  return (
    row.op === blank.op &&
    row.column === blank.column &&
    (row.value ?? "") === "" &&
    (row.from ?? "") === "" &&
    (row.to ?? "") === ""
  );
}

/** A lone row nobody has edited is the same as no rows, so the state stays as it starts. */
function foldedRows(rows: FluAdvancedRow[]): FluAdvancedRow[] {
  return rows.length === 1 && isBlankRow(rows[0]) ? [] : rows;
}

/** The names of a row's buttons; the focus effect after a removal finds the button by its name. */
const addRowLabel = "Add row";

function removeRowLabel(number: number): string {
  return `Remove row ${String(number)}`;
}

interface CriteriaRowProps {
  row: FluAdvancedRow;
  /** 1-based, for names ("Row 2 value"). */
  number: number;
  onChange: (row: FluAdvancedRow) => void;
  /** Only the rows after the first can be removed. */
  onRemove?: () => void;
  /** Only the first row carries the add button (legacy). */
  onAdd?: () => void;
}

/** The value inputs of the row's field: one text box, a number range, or a date range. */
function CriteriaValues({ row, number, onChange }: Pick<CriteriaRowProps, "row" | "number" | "onChange">) {
  const field = fluAdvancedField(row.column);
  const kind = field?.kind ?? row.kind;
  const idBase = `flu-criteria-${String(number)}`;
  if (kind === "date") {
    return (
      <>
        <div className="min-w-40 flex-1">
          <FluDateField
            id={`${idBase}-from`}
            label={`Row ${String(number)} start date`}
            pickerLabel={`Pick row ${String(number)} start date`}
            hideLabel
            value={row.from ?? ""}
            onChange={(from) => {
              onChange({ ...row, from });
            }}
          />
        </div>
        <div className="min-w-40 flex-1">
          <FluDateField
            id={`${idBase}-to`}
            label={`Row ${String(number)} end date`}
            pickerLabel={`Pick row ${String(number)} end date`}
            hideLabel
            value={row.to ?? ""}
            onChange={(to) => {
              onChange({ ...row, to });
            }}
          />
        </div>
      </>
    );
  }
  if (kind === "numeric") {
    const inputMode = field?.numberType === "decimal" ? "decimal" : "numeric";
    return (
      <div className="flex min-w-40 flex-1 items-center gap-2">
        <ServiceInput
          id={`${idBase}-from`}
          value={row.from ?? ""}
          placeholder="From"
          inputMode={inputMode}
          autoComplete="off"
          aria-label={`Row ${String(number)} from`}
          onChange={(event) => {
            onChange({ ...row, from: event.target.value });
          }}
        />
        <span aria-hidden="true" className="text-sm text-muted-foreground">
          to
        </span>
        <ServiceInput
          id={`${idBase}-to`}
          value={row.to ?? ""}
          placeholder="To"
          inputMode={inputMode}
          autoComplete="off"
          aria-label={`Row ${String(number)} to`}
          onChange={(event) => {
            onChange({ ...row, to: event.target.value });
          }}
        />
      </div>
    );
  }
  return (
    <div className="min-w-40 flex-1">
      <ServiceInput
        id={`${idBase}-value`}
        value={row.value ?? ""}
        placeholder="Value"
        autoComplete="off"
        aria-label={`Row ${String(number)} value`}
        onChange={(event) => {
          onChange({ ...row, value: event.target.value });
        }}
      />
    </div>
  );
}

function CriteriaRow({ row, number, onChange, onRemove, onAdd }: CriteriaRowProps) {
  return (
    <div role="group" aria-label={`Additional criteria row ${String(number)}`} className="flex flex-wrap items-start gap-2">
      {/* The first row has no operator to join with (the legacy form hid it too). */}
      {number > 1 && (
        <div className="w-24">
          <Select
            items={operatorItems}
            value={row.op}
            onValueChange={(op) => {
              if (op === "AND" || op === "OR" || op === "NOT") onChange({ ...row, op });
            }}
          >
            <ServiceSelectTrigger aria-label={`Row ${String(number)} operator`}>
              <SelectValue />
            </ServiceSelectTrigger>
            <SelectContent>
              <SelectGroup>
                {operators.map((operator) => (
                  <SelectItem key={operator} value={operator}>
                    {operator}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="w-full sm:w-52">
        <Select
          items={fieldItems}
          value={row.column}
          onValueChange={(column) => {
            // Another field takes other inputs, so the row starts over (as in the legacy form).
            if (typeof column === "string" && column !== row.column) onChange(rowForField(row.op, column));
          }}
        >
          <ServiceSelectTrigger aria-label={`Row ${String(number)} field`}>
            <SelectValue />
          </ServiceSelectTrigger>
          <SelectContent>
            {fieldGroups.map((group) => (
              <SelectGroup key={group.name}>
                <SelectLabel>{group.name}</SelectLabel>
                {group.fields.map((field) => (
                  <SelectItem key={field.name} value={field.name}>
                    {field.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <CriteriaValues row={row} number={number} onChange={onChange} />
      {onRemove && <ServiceAddButton icon={Minus} aria-label={removeRowLabel(number)} onClick={onRemove} />}
      {onAdd && <ServiceAddButton aria-label={addRowLabel} onClick={onAdd} />}
    </div>
  );
}

/**
 * The "Additional Criteria" builder: field, value and an AND / OR / NOT joining
 * each row to the ones above it (`advancedRowsClause` combines them left to
 * right; a NOT row is negated on its own, the first filled one included). The
 * first row stands for "no rows" until it is edited.
 */
function AdditionalCriteria({ state, onChange }: FluSectionProps) {
  const rows = displayedRows(state.advanced);
  const rowsRef = useRef<HTMLDivElement>(null);
  // The row whose button takes focus once a removal has rendered: its Remove button, or Add for the first.
  const focusRow = useRef<number | null>(null);

  // Removing the last row unmounts the button that had focus, which would drop it to the page.
  useEffect(() => {
    const target = focusRow.current;
    if (target === null) return;
    focusRow.current = null;
    const name = target === 0 ? addRowLabel : removeRowLabel(target + 1);
    rowsRef.current?.querySelector<HTMLElement>(`button[aria-label="${name}"]`)?.focus();
  });

  return (
    <div className="space-y-3">
      <span id="flu-criteria-title" className="service-card-label">
        Additional Criteria
      </span>
      <div ref={rowsRef} role="group" aria-labelledby="flu-criteria-title" className="space-y-3">
        {rows.map((row, index) => (
          <CriteriaRow
            // A row has no id of its own, and rows are only added or removed by position.
            key={index}
            row={row}
            number={index + 1}
            onChange={(next) => {
              onChange({
                advanced: foldedRows(rows.map((entry, position) => (position === index ? next : entry))),
              });
            }}
            onRemove={
              index > 0
                ? () => {
                    // Another row's button takes the removed one's place, except after the last row.
                    if (index === rows.length - 1) focusRow.current = index - 1;
                    onChange({ advanced: foldedRows(rows.filter((_, position) => position !== index)) });
                  }
                : undefined
            }
            onAdd={
              index === 0
                ? () => {
                    onChange({ advanced: [...rows, blankRow()] });
                  }
                : undefined
            }
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

/**
 * The collapsed-by-default "Advanced options" card: BioProject, the submission
 * dates, source, passage and the additional criteria. Whether it is open is part
 * of the search state (`showAdvanced`), which also decides whether the source and
 * passage lists are read; a closed card still searches with what it holds.
 */
export function FluAdvancedOptions({
  state,
  onChange,
  options,
}: FluSectionProps & Pick<FluOptionSectionProps, "options">) {
  return (
    <Card>
      <Collapsible
        open={state.showAdvanced}
        onOpenChange={(showAdvanced) => {
          onChange({ showAdvanced });
        }}
        className="flex flex-col gap-4"
      >
        <ServiceCardHeader>
          {/* The card title is a div, so the heading is its own element: the level-2 heading its siblings, the accordion items, are. */}
          <ServiceCardTitle>
            <h2>Advanced options</h2>
          </ServiceCardTitle>
          <ServiceCardDescription>
            Filter by BioProject, submission date, isolation source, and passage history.
          </ServiceCardDescription>
          <CardAction>
            <CollapsibleTrigger render={<Button type="button" variant="outline" size="sm" />}>
              {state.showAdvanced ? "Hide advanced" : "Show advanced"}
            </CollapsibleTrigger>
          </CardAction>
        </ServiceCardHeader>
        <CollapsibleContent keepMounted={false} className="space-y-4">
          <ServiceCardContent>
            <div className="service-card-row">
              <div className="service-card-row-item">
                <ServiceLabel htmlFor="flu-bioproject">BioProject</ServiceLabel>
                <ServiceInput
                  id="flu-bioproject"
                  value={state.bioproject}
                  placeholder="e.g. PRJNA1102327"
                  autoComplete="off"
                  onChange={(event) => {
                    onChange({ bioproject: event.target.value });
                  }}
                />
              </div>
              <FluDateField
                id="flu-submitted-from"
                label="Submitted From"
                value={state.submissionDateFrom}
                onChange={(submissionDateFrom) => {
                  onChange({ submissionDateFrom });
                }}
              />
              <FluDateField
                id="flu-submitted-to"
                label="Submitted To"
                value={state.submissionDateTo}
                onChange={(submissionDateTo) => {
                  onChange({ submissionDateTo });
                }}
              />
            </div>
            <Separator />
            <div className="service-card-row">
              <div className="service-card-row-item">
                <ServiceLabel htmlFor="flu-source">Source</ServiceLabel>
                <SearchableSelect
                  id="flu-source"
                  options={options.isolationSource.options}
                  value={state.isolationSource}
                  ariaLabel="Source"
                  isLoading={options.isolationSource.isLoading}
                  error={options.isolationSource.error}
                  onChange={(isolationSource) => {
                    onChange({ isolationSource });
                  }}
                />
              </div>
              <div className="service-card-row-item">
                <ServiceLabel htmlFor="flu-passage">Passage</ServiceLabel>
                <SearchableSelect
                  id="flu-passage"
                  options={options.passage.options}
                  value={state.passage}
                  ariaLabel="Passage"
                  isLoading={options.passage.isLoading}
                  error={options.passage.error}
                  onChange={(passage) => {
                    onChange({ passage });
                  }}
                />
              </div>
            </div>
            <Separator />
            <AdditionalCriteria state={state} onChange={onChange} />
          </ServiceCardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
