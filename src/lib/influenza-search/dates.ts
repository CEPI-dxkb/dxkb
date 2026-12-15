/**
 * The date clauses and the "Additional criteria" rows of the Influenza Search
 * (legacy spec sections 5.4 and 5.8), and their validation.
 *
 * The clause functions assume valid input: `buildInfluenzaSearch` reports
 * `fluDateErrors(state)` and builds no clause while there are any. A form date is
 * `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; a From bound stands for the first day of its
 * period and a To bound for the last.
 */
import { formatInteger } from "@/lib/number-format";
import { escapeRqlValue, rqlAnd, rqlAnyOf } from "@/lib/views/rql";

import { fluAdvancedField, type FluAdvancedField } from "./advanced-fields";
import { rangeBounds, rangeClause } from "./range";
import type { FluAdvancedKind, FluAdvancedRow, FluSearchState } from "./types";

interface Day {
  year: number;
  month: number;
  day: number;
}

const fluDatePattern = /^\d{4}(-\d{2}(-\d{2})?)?$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : monthLengths[month - 1];
}

/** The numbers of a form date, or undefined when it is not one (or not a real calendar date). */
function dateParts(value: string): { year: number; month?: number; day?: number } | undefined {
  if (!fluDatePattern.test(value)) return undefined;
  const parts = value.split("-").map(Number);
  const year = parts[0];
  const month = parts.length > 1 ? parts[1] : undefined;
  const day = parts.length > 2 ? parts[2] : undefined;
  if (month !== undefined && (month < 1 || month > 12)) return undefined;
  if (month !== undefined && day !== undefined && (day < 1 || day > daysInMonth(year, month))) {
    return undefined;
  }
  return { year, month, day };
}

/** `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, and a real calendar date. A blank value is not one: callers skip blank fields. */
export function isValidFluDate(value: string): boolean {
  return dateParts(value) !== undefined;
}

/** The first day `value` stands for (`2024` is 2024-01-01, `2024-02` is 2024-02-01). */
function firstDay(value: string): Day | undefined {
  const parts = dateParts(value);
  if (!parts) return undefined;
  return { year: parts.year, month: parts.month ?? 1, day: parts.day ?? 1 };
}

/** The last day `value` stands for (`2024` is 2024-12-31, `2024-02` is 2024-02-29). */
function lastDay(value: string): Day | undefined {
  const parts = dateParts(value);
  if (!parts) return undefined;
  const month = parts.month ?? 12;
  return { year: parts.year, month, day: parts.day ?? daysInMonth(parts.year, month) };
}

function dayKey({ year, month, day }: Day): number {
  return year * 10_000 + month * 100 + day;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function dayText({ year, month, day }: Day): string {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

// ---------------------------------------------------------------------------
// Collection date
// ---------------------------------------------------------------------------

/**
 * `collection_date` is a Solr string holding `YYYY`, `YYYY-MM` or `YYYY-MM-DD`,
 * compared as text. These Solr regexes, `encodeURIComponent`-ed and unquoted (a
 * quoted regex matches nothing), pick out one precision each. The full-date one
 * is the legacy `fullCollectionDatePattern`: its alternatives are expanded so it
 * has no parentheses, which the Data API would reject in a value.
 */
const fullDatePattern = encodeURIComponent(
  "/[0-9]{4}-0[1-9]-0[1-9]|[0-9]{4}-0[1-9]-[12][0-9]|[0-9]{4}-0[1-9]-3[01]|[0-9]{4}-1[0-2]-0[1-9]|[0-9]{4}-1[0-2]-[12][0-9]|[0-9]{4}-1[0-2]-3[01]/",
);
const monthPattern = encodeURIComponent("/[0-9]{4}-[0-9]{2}/");
const yearPattern = encodeURIComponent("/[0-9]{4}/");

/** One end of a branch's interval: a sortable key and the text written to the RQL. */
interface Bound {
  key: number;
  text: string;
}

/**
 * A branch's lower or upper bound: `undefined` leaves that end open, `"none"`
 * says the bound rounds past the years a record can hold (0000 to 9999), so the
 * branch can match nothing.
 */
type BranchBound = Bound | undefined | "none";

function yearBound(year: number): BranchBound {
  return year < 0 || year > 9999 ? "none" : { key: year, text: pad(year, 4) };
}

function monthBound(year: number, month: number): BranchBound {
  if (month > 12) return monthBound(year + 1, 1);
  if (month < 1) return monthBound(year - 1, 12);
  if (year < 0 || year > 9999) return "none";
  return { key: year * 100 + month, text: `${pad(year, 4)}-${pad(month, 2)}` };
}

/** Records of one precision inside `[lo, hi]`, or nothing when the interval is empty. */
function precisionBranch(pattern: string, lo: BranchBound, hi: BranchBound): string | undefined {
  if (lo === "none" || hi === "none") return undefined;
  if (lo && hi && lo.key > hi.key) return undefined;
  return rqlAnd(
    `eq(collection_date,${pattern})`,
    ...rangeBounds("collection_date", lo?.text, hi?.text),
  );
}

/** Month records wholly inside the interval: a lower bound after the 1st starts at the next month. */
function monthBranch(lower: Day | undefined, upper: Day | undefined): string | undefined {
  const lo = lower && monthBound(lower.year, lower.day === 1 ? lower.month : lower.month + 1);
  const hi =
    upper &&
    monthBound(
      upper.year,
      upper.day === daysInMonth(upper.year, upper.month) ? upper.month : upper.month - 1,
    );
  return precisionBranch(monthPattern, lo, hi);
}

/** Year records wholly inside the interval: a lower bound after Jan 1 starts at the next year. */
function yearBranch(lower: Day | undefined, upper: Day | undefined): string | undefined {
  const lo = lower && yearBound(lower.month === 1 && lower.day === 1 ? lower.year : lower.year + 1);
  const hi = upper && yearBound(upper.month === 12 && upper.day === 31 ? upper.year : upper.year - 1);
  return precisionBranch(yearPattern, lo, hi);
}

function fullDateBound(day: Day | undefined): Bound | undefined {
  return day && { key: dayKey(day), text: dayText(day) };
}

/**
 * Collected From / To (legacy `_buildCollectionDateQuery`): a record matches when
 * it lies wholly inside the interval at its own precision. A full date must be
 * inside it; a `YYYY-MM` record's whole month must be (so From 2024-01-15 starts
 * the month branch at 2024-02); a `YYYY` record's whole year must be. The three
 * branches are OR-ed, a branch whose rounded interval is empty is left out, and a
 * missing bound leaves that end open. `fullOnly` ("Full collection dates only")
 * keeps the full-date branch alone, and without dates matches every full date.
 *
 * Ranges go through `rangeBounds` (`gt`/`lt`, inclusive on this API). The ticket
 * range 2024-01-01..2026-12-31 gives the live-verified 16,063 genomes.
 */
export function collectionDateClause(
  from: string,
  to: string,
  fullOnly: boolean,
): string | undefined {
  const lower = from === "" ? undefined : firstDay(from);
  const upper = to === "" ? undefined : lastDay(to);
  if (!lower && !upper) return fullOnly ? `eq(collection_date,${fullDatePattern})` : undefined;

  const branches = [
    precisionBranch(fullDatePattern, fullDateBound(lower), fullDateBound(upper)),
    ...(fullOnly ? [] : [monthBranch(lower, upper), yearBranch(lower, upper)]),
  ].filter((branch): branch is string => branch !== undefined);
  return branches.length === 0 ? undefined : rqlAnyOf(branches);
}

// ---------------------------------------------------------------------------
// Solr date fields (completion_date, date_inserted, date_modified)
// ---------------------------------------------------------------------------

/**
 * An inclusive range on a Solr date field, from the start of From's first day
 * to the end of To's last day. A bare date on such a field is HTTP 400 (and the
 * validator lets it through), so a bound is always a full ISO instant, its
 * colons percent-encoded as the validator's canonical form writes them.
 */
function instantRangeClause(field: string, from: string, to: string): string | undefined {
  const lower = from === "" ? undefined : firstDay(from);
  const upper = to === "" ? undefined : lastDay(to);
  return rangeClause(
    field,
    lower && `${dayText(lower)}T00%3A00%3A00Z`,
    upper && `${dayText(upper)}T23%3A59%3A59Z`,
  );
}

/** Submitted From / To, on `completion_date` (legacy `_buildDateQuery`). */
export function submissionDateClause(from: string, to: string): string | undefined {
  return instantRangeClause("completion_date", from, to);
}

// ---------------------------------------------------------------------------
// Additional criteria rows
// ---------------------------------------------------------------------------

function rowText(value: string | undefined): string {
  return value?.trim() ?? "";
}

/** A row with no value (text) or no bound (range) adds nothing and is not checked. */
function isEmptyRow(row: FluAdvancedRow): boolean {
  if (row.kind === "str") return rowText(row.value) === "";
  return rowText(row.from) === "" && rowText(row.to) === "";
}

const decimalPattern = /^-?\d+(\.\d+)?$/;
const integerPattern = /^-?\d+$/;

/** The number as the validator writes it (`007` is `7`), or nothing for a blank bound. */
function numberBound(text: string): string | undefined {
  return text === "" ? undefined : String(Number(text));
}

/** One row's clause, or nothing for an empty or invalid row. */
function advancedRowClause(row: FluAdvancedRow): string | undefined {
  const field = fluAdvancedField(row.column);
  if (!field || field.kind !== row.kind || isEmptyRow(row)) return undefined;
  const from = rowText(row.from);
  const to = rowText(row.to);
  switch (field.kind) {
    case "str":
      // Encoded like the form's own text filters; a `*` stays a wildcard, as in legacy rows.
      return `eq(${field.name},${escapeRqlValue(encodeURIComponent(rowText(row.value)))})`;
    case "numeric":
      return rangeClause(field.name, numberBound(from), numberBound(to));
    case "date":
      return field.name === "collection_date"
        ? collectionDateClause(from, to, false)
        : instantRangeClause(field.name, from, to);
  }
}

/** The row's clause as the row asks for it: NOT negates that row on its own, AND and OR leave it as it is. */
function operandOf(row: FluAdvancedRow, clause: string): string {
  return row.op === "NOT" ? `not(${clause})` : clause;
}

/**
 * The "Additional criteria" rows as one clause (legacy `SearchBase` rows, with
 * the single-argument `or()` bug fixed). Empty rows are skipped. A NOT row is
 * negated on its own, the first filled row included (legacy negated each row
 * alone); the first filled row's AND or OR has nothing to join, so it changes
 * nothing. The rest combine strictly left to right: each row joins everything
 * before it with AND (`and(acc,row)`), OR (`or(acc,row)`) or NOT
 * (`and(acc,not(row))`). A run of the same operator is written as one
 * `and(...)` / `or(...)`, which reads the same and nests less (the validator
 * caps nesting).
 */
export function advancedRowsClause(rows: readonly FluAdvancedRow[]): string | undefined {
  let operator: "and" | "or" | undefined;
  let operands: string[] = [];
  for (const row of rows) {
    const clause = advancedRowClause(row);
    if (clause === undefined) continue;
    const operand = operandOf(row, clause);
    if (operands.length === 0) {
      operands = [operand];
      continue;
    }
    const joiner = row.op === "OR" ? "or" : "and";
    if (operator !== undefined && operator !== joiner) {
      operands = [`${operator}(${operands.join(",")})`];
    }
    operator = joiner;
    operands.push(operand);
  }
  if (operands.length === 0) return undefined;
  return operator === undefined ? operands[0] : `${operator}(${operands.join(",")})`;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function dateFormatError(label: string): string {
  return `${label} must be YYYY, YYYY-MM or YYYY-MM-DD.`;
}

/** A malformed From or To, else From's first day after To's last day. Blank bounds are skipped. */
function datePairErrors(
  fromText: string,
  toText: string,
  fromLabel: string,
  toLabel: string,
  laterError: string,
): string[] {
  const from = fromText.trim();
  const to = toText.trim();
  const errors: string[] = [];
  const lower = from === "" ? undefined : firstDay(from);
  const upper = to === "" ? undefined : lastDay(to);
  if (from !== "" && !lower) errors.push(dateFormatError(fromLabel));
  if (to !== "" && !upper) errors.push(dateFormatError(toLabel));
  if (lower && upper && dayKey(lower) > dayKey(upper)) errors.push(laterError);
  return errors;
}

const kindDescriptions = {
  str: "text",
  numeric: "a number range",
  date: "a date range",
} as const satisfies Record<FluAdvancedKind, string>;

const safeIntegerRange = `a whole number between ${formatInteger(-Number.MAX_SAFE_INTEGER)} and ${formatInteger(Number.MAX_SAFE_INTEGER)}`;

/** What a non-blank bound must be instead, or nothing when it is usable. */
function boundShouldBe(text: string, integer: boolean): string | undefined {
  if (text === "") return undefined;
  if (!(integer ? integerPattern : decimalPattern).test(text)) return integer ? "a whole number" : "a number";
  // `numberBound` writes the number, so past this a different one is searched: rounded, and as `1e+21` from 22 digits.
  if (integer && !Number.isSafeInteger(Number(text))) return safeIntegerRange;
  return undefined;
}

/**
 * An integer field takes whole numbers only: a decimal bound on one is HTTP 400
 * at the Data API, and the validator lets it through. A whole number beyond
 * `Number.MAX_SAFE_INTEGER` is refused too, rather than searched rounded.
 */
function numberPairErrors(field: FluAdvancedField, from: string, to: string): string[] {
  const { label } = field;
  const integer = field.numberType !== "decimal";
  const errors: string[] = [];
  const fromShouldBe = boundShouldBe(from, integer);
  const toShouldBe = boundShouldBe(to, integer);
  if (fromShouldBe !== undefined) errors.push(`${label} From must be ${fromShouldBe}.`);
  if (toShouldBe !== undefined) errors.push(`${label} To must be ${toShouldBe}.`);
  if (errors.length === 0 && from !== "" && to !== "" && Number(from) > Number(to)) {
    errors.push(`${label} From must not be greater than To.`);
  }
  return errors;
}

function advancedRowErrors(row: FluAdvancedRow, rowNumber: number): string[] {
  if (isEmptyRow(row)) return [];
  const field = fluAdvancedField(row.column);
  const errors: string[] = [];
  if (!field) {
    errors.push(`${row.column} is not a field you can search.`);
  } else if (field.kind !== row.kind) {
    errors.push(`${field.label} is searched by ${kindDescriptions[field.kind]}.`);
  } else if (field.kind === "numeric") {
    errors.push(...numberPairErrors(field, rowText(row.from), rowText(row.to)));
  } else if (field.kind === "date") {
    errors.push(
      ...datePairErrors(
        rowText(row.from),
        rowText(row.to),
        `${field.label} From`,
        `${field.label} To`,
        `${field.label} From must not be later than To.`,
      ),
    );
  }
  return errors.map((error) => `Additional criteria row ${String(rowNumber)}: ${error}`);
}

/**
 * Why the dates or the additional criteria cannot be searched. Also validates
 * the "Additional criteria" rows. The order: the Collected pair (malformed From,
 * malformed To, From after To), then the Submitted pair likewise, then each
 * non-empty row's problems by its position in `state.advanced`.
 */
export function fluDateErrors(state: FluSearchState): string[] {
  return [
    ...datePairErrors(
      state.collectionDateFrom,
      state.collectionDateTo,
      "Collected From",
      "Collected To",
      "Collected From must not be later than Collected To.",
    ),
    ...datePairErrors(
      state.submissionDateFrom,
      state.submissionDateTo,
      "Submitted From",
      "Submitted To",
      "Submitted From must not be later than Submitted To.",
    ),
    ...state.advanced.flatMap((row, index) => advancedRowErrors(row, index + 1)),
  ];
}
