/**
 * The Influenza Search bookmark: the legacy page's `fluSearch` v1 hash param
 * (legacy spec section 7), read and written as pure functions over
 * `FluSearchState`. The hash is `#fluSearch=<URL-encoded JSON>`, and the JSON is
 *
 *   { version: 1, dataType, virusTypes, fields, accessions, advanced, showAdvanced }
 *
 * where `fields` holds only the non-empty values, under the legacy flat key
 * names (`seqLengthFrom`/`seqLengthTo` for `lengthFrom`/`lengthTo`, one `segXX`
 * checkbox per segment). A bookmark from the legacy page, and the hash the
 * ticket quotes, restore here; what this module writes restores there too.
 *
 * Reading is defensive: a hash is user input, so every value is coerced to the
 * type its field has and what does not fit is dropped, never thrown. What is
 * left goes through `applyFluChange`, so a restored state obeys the same rules
 * as an edited one.
 */
import { z } from "zod";

import { toQueryString } from "@/lib/url";

import { fluAdvancedField } from "./advanced-fields";
import { applyFluChange } from "./normalize";
import { fluSegments } from "./options";
import {
  defaultFluSearchState,
  fluVirusTypes,
  type FluAdvancedKind,
  type FluAdvancedOperator,
  type FluAdvancedRow,
  type FluDataType,
  type FluSearchState,
  type FluSegment,
  type FluVirusType,
} from "./types";

/** A hash longer than this (with its `#`) is not written; the caller shows a notice instead. */
export const maxFluHashLength = 4000;

export const fluSegmentBookmarkNotice =
  "Segment / sequence search is not available in DXKB yet; showing Genome / Strain.";

/** Added to `fluSegmentBookmarkNotice` when the bookmark held a length range: it filtered segment length, which a genome search has no use for. */
export const fluSegmentLengthNotice = "The bookmark's length range was not restored, because it filtered segment length.";

/** Shown when an additional-criteria row's bookmarked type is not its field's and its values could not be carried across. */
export const fluCriteriaTypeNotice =
  "Some additional criteria are searched differently now, so their values were not restored.";

/** Shown when the bookmark held a State the form then hid: State applies to the United States only (the legacy page also showed it with no country chosen). */
export const fluStateNotice =
  "The bookmark's State was not restored, because State applies to the United States only.";

/**
 * The most additional-criteria rows a bookmark restores. A hash is user input
 * and every row is a line of the form, so a crafted link with thousands of valid
 * rows would freeze the tab; the legacy page's own bookmarks held a handful.
 */
export const maxRestoredAdvancedRows = 50;

function fluRowsCappedNotice(): string {
  return `Only the first ${String(maxRestoredAdvancedRows)} additional criteria rows were restored.`;
}

/** Shown when `serializeFluHash` reports `tooLarge`: the address then holds no search (the legacy page kept it in history state, DXKB does not). */
export const fluHashTooLargeNotice = "This search is too large to bookmark or share by URL.";

const fluSearchParam = "fluSearch";
/** The legacy page's internal "come back to this search" id; a write drops it. */
const fluReturnParam = "fluReturn";

// ---------------------------------------------------------------------------
// The legacy `fields` keys
// ---------------------------------------------------------------------------

type TextStateKey =
  | "hostGroup"
  | "geographicGroup"
  | "stateProvince"
  | "collectionDateFrom"
  | "collectionDateTo"
  | "season"
  | "strainName"
  | "lengthFrom"
  | "lengthTo"
  | "h1CladeGlobal"
  | "h1CladeUs"
  | "h3Clade"
  | "h5Clade"
  | "subclade"
  | "gene"
  | "product"
  | "bioproject"
  | "submissionDateFrom"
  | "submissionDateTo"
  | "isolationSource"
  | "passage";

type MultiStateKey =
  | "hostName"
  | "isolationCountry"
  | "haSubtype"
  | "naSubtype"
  | "fullSubtype"
  | "fluBSubtype";

type FlagStateKey = "excludeDeprecated" | "fullCollectionDate" | "completeGenome";

type FieldSpec =
  | { kind: "text"; key: string; state: TextStateKey }
  | { kind: "multi"; key: string; state: MultiStateKey }
  | { kind: "flag"; key: string; state: FlagStateKey }
  | { kind: "segment"; key: string; segment: FluSegment };

function text(state: TextStateKey, key: string = state): FieldSpec {
  return { kind: "text", key, state };
}

function multi(state: MultiStateKey): FieldSpec {
  return { kind: "multi", key: state, state };
}

function flag(state: FlagStateKey): FieldSpec {
  return { kind: "flag", key: state, state };
}

/**
 * Every key the page writes, in the legacy control order (the order of the
 * ticket's hash). The legacy `reference` and `sequenceStatus` keys are not here:
 * the page offers neither, so a bookmark that carries them restores without.
 */
const fieldSpecs: readonly FieldSpec[] = [
  flag("excludeDeprecated"),
  text("hostGroup"),
  multi("hostName"),
  text("geographicGroup"),
  multi("isolationCountry"),
  text("stateProvince"),
  text("collectionDateFrom"),
  text("collectionDateTo"),
  text("season"),
  flag("fullCollectionDate"),
  text("strainName"),
  text("lengthFrom", "seqLengthFrom"),
  text("lengthTo", "seqLengthTo"),
  flag("completeGenome"),
  text("gene"),
  text("product"),
  ...fluSegments.map((segment): FieldSpec => ({ kind: "segment", key: `seg${segment}`, segment })),
  multi("haSubtype"),
  multi("naSubtype"),
  multi("fullSubtype"),
  multi("fluBSubtype"),
  text("h1CladeGlobal"),
  text("h1CladeUs"),
  text("h3Clade"),
  text("h5Clade"),
  text("subclade"),
  text("bioproject"),
  text("submissionDateFrom"),
  text("submissionDateTo"),
  text("isolationSource"),
  text("passage"),
];

// ---------------------------------------------------------------------------
// The JSON payload
// ---------------------------------------------------------------------------

interface AdvancedPayloadRow {
  op: FluAdvancedOperator;
  column: string;
  type: FluAdvancedKind;
  value?: string;
  from?: string;
  to?: string;
}

interface FluPayload {
  version: 1;
  dataType: FluDataType;
  virusTypes: FluVirusType[];
  fields: Record<string, boolean | string | string[]>;
  accessions: string;
  advanced: AdvancedPayloadRow[];
  showAdvanced: boolean;
}

/** A row the page can search: its column is one the form offers (this drops legacy `-----` headers and blanks). */
function isSearchableRow(row: FluAdvancedRow): boolean {
  return fluAdvancedField(row.column) !== undefined;
}

function payloadRow(row: FluAdvancedRow): AdvancedPayloadRow {
  const { op, column, kind } = row;
  if (kind === "str") return { op, column, type: kind, value: row.value ?? "" };
  return { op, column, type: kind, from: row.from ?? "", to: row.to ?? "" };
}

function payloadFields(state: FluSearchState): FluPayload["fields"] {
  const fields: FluPayload["fields"] = {};
  for (const spec of fieldSpecs) {
    switch (spec.kind) {
      case "text":
        if (state[spec.state] !== "") fields[spec.key] = state[spec.state];
        break;
      case "multi":
        if (state[spec.state].length > 0) fields[spec.key] = [...state[spec.state]];
        break;
      case "flag":
        if (state[spec.state]) fields[spec.key] = true;
        break;
      case "segment":
        if (state.segments.includes(spec.segment)) fields[spec.key] = true;
        break;
    }
  }
  return fields;
}

function toPayload(state: FluSearchState): FluPayload {
  return {
    version: 1,
    dataType: state.dataType,
    virusTypes: [...state.virusTypes],
    fields: payloadFields(state),
    accessions: state.accessions,
    advanced: state.advanced.filter(isSearchableRow).map(payloadRow),
    showAdvanced: state.showAdvanced,
  };
}

const defaultPayloadJson = JSON.stringify(toPayload(defaultFluSearchState));

/** True when writing `state` would leave nothing to bookmark (the bare URL stays clean). */
export function isDefaultFluState(state: FluSearchState): boolean {
  return JSON.stringify(toPayload(state)) === defaultPayloadJson;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const advancedOperators = ["AND", "OR", "NOT"] as const satisfies readonly FluAdvancedOperator[];
const advancedKinds = ["str", "numeric", "date"] as const satisfies readonly FluAdvancedKind[];

/** The envelope: a wrong `version` or a `fields` that is not an object rejects the whole bookmark, every other part falls back. */
const bookmarkSchema = z.object({
  version: z.literal(1),
  dataType: z.enum(["genome", "segment", "protein"]).catch("genome"),
  virusTypes: z.array(z.unknown()).catch([]),
  fields: z.record(z.string(), z.unknown()),
  accessions: z.string().catch(""),
  advanced: z.array(z.unknown()).catch([]),
  showAdvanced: z.boolean().catch(false),
});

const advancedRowSchema = z.object({
  op: z.enum(advancedOperators).catch("AND"),
  column: z.string(),
  // The legacy page wrote "decimal" for a decimal field; it is a numeric row here.
  type: z
    .union([z.enum(advancedKinds), z.literal("decimal").transform((): "numeric" => "numeric")])
    .optional()
    .catch(undefined),
  value: z.string().catch(""),
  from: z.string().catch(""),
  to: z.string().catch(""),
});

function isVirusType(value: unknown): value is FluVirusType {
  return fluVirusTypes.some((type) => type === value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

interface RestoredRow {
  row: FluAdvancedRow;
  /** The bookmark's type was not the field's and values could not be carried across. */
  valuesDropped: boolean;
}

/**
 * Rows that name no offered column are dropped. A row always takes its field's
 * kind (a bookmarked type that differs, as for the legacy numeric Contig N50 and
 * CheckM fields that are text here, would leave a row the form draws as one kind
 * and Search refuses as the other). Its values come across only from a range
 * that names one value (From equal to To) into a text field; any other
 * mismatch starts the row empty, since a bound is not an equality and a text
 * value is not a range.
 */
function restoredRow(entry: unknown): RestoredRow | undefined {
  const parsed = advancedRowSchema.safeParse(entry);
  if (!parsed.success) return undefined;
  const { op, column, type, value, from, to } = parsed.data;
  const field = fluAdvancedField(column);
  if (!field) return undefined;
  const { kind } = field;
  if (type === undefined || type === kind) {
    return { row: kind === "str" ? { op, column, kind, value } : { op, column, kind, from, to }, valuesDropped: false };
  }
  const hadValues = value !== "" || from !== "" || to !== "";
  const single = type !== "str" && from !== "" && from === to ? from : "";
  if (kind === "str") {
    return { row: { op, column, kind, value: single }, valuesDropped: hadValues && single === "" };
  }
  return { row: { op, column, kind, from: "", to: "" }, valuesDropped: hadValues };
}

/** The first `maxRestoredAdvancedRows` rows that restore; stops reading at the cap, so a huge `advanced` array costs nothing more. */
function restoredRows(entries: readonly unknown[]): { rows: FluAdvancedRow[]; valuesDropped: boolean; capped: boolean } {
  const rows: FluAdvancedRow[] = [];
  let valuesDropped = false;
  for (const entry of entries) {
    const restored = restoredRow(entry);
    if (!restored) continue;
    if (rows.length === maxRestoredAdvancedRows) return { rows, valuesDropped, capped: true };
    rows.push(restored.row);
    valuesDropped ||= restored.valuesDropped;
  }
  return { rows, valuesDropped, capped: false };
}

/** The patch a `fields` object makes: only the keys it holds, each coerced to its field's type. */
function restoredFields(fields: Record<string, unknown>): Partial<FluSearchState> {
  const patch: Partial<Record<TextStateKey, string>> &
    Partial<Record<MultiStateKey, string[]>> &
    Partial<Record<FlagStateKey, boolean>> = {};
  const segments: FluSegment[] = [];
  for (const spec of fieldSpecs) {
    const value = fields[spec.key];
    switch (spec.kind) {
      case "text":
        if (isString(value)) patch[spec.state] = value;
        break;
      case "multi":
        // `applyFluChange` keeps the first five distinct entries.
        if (Array.isArray(value)) patch[spec.state] = value.filter(isString);
        break;
      case "flag":
        // A key that is absent is false (the legacy default checks Exclude deprecated by writing it).
        patch[spec.state] = value === true;
        break;
      case "segment":
        if (value === true) segments.push(spec.segment);
        break;
    }
  }
  return { ...patch, segments };
}

/**
 * The form shows no operator on the first row (nothing precedes it), so a first
 * row that carries NOT or OR from a legacy or hand-made hash would act with no
 * control to see or undo it. Its operator is AND.
 */
function withFirstRowAnd(rows: readonly FluAdvancedRow[]): FluAdvancedRow[] {
  return rows.map((row, index) => (index === 0 && row.op !== "AND" ? { ...row, op: "AND" } : row));
}

/** What a bookmark restores from: the legacy page's blank form, where a missing Exclude deprecated is off. */
const restoreBase: FluSearchState = { ...defaultFluSearchState, excludeDeprecated: false };

function stripHash(hash: string): string {
  return hash.replace(/^#/, "");
}

function parseJson(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

/**
 * The state a `fluSearch` hash holds, with a notice when part of it could not be
 * restored; `null` when the hash has none or it is not a version 1 bookmark
 * (the caller keeps the default form). `hash` may start with `#`.
 */
export function parseFluHash(hash: string): { state: FluSearchState; notice?: string } | null {
  const json = new URLSearchParams(stripHash(hash)).get(fluSearchParam);
  if (json === null) return null;
  const parsed = bookmarkSchema.safeParse(parseJson(json));
  if (!parsed.success) return null;
  const bookmark = parsed.data;

  const isSegment = bookmark.dataType === "segment";
  const fields = restoredFields(bookmark.fields);
  // A segment bookmark's length range filtered segment length; a genome search would filter genome length with it.
  const droppedLength = isSegment && ((fields.lengthFrom ?? "") !== "" || (fields.lengthTo ?? "") !== "");
  const criteria = restoredRows(bookmark.advanced);
  const state = applyFluChange(restoreBase, {
    ...fields,
    ...(isSegment ? { lengthFrom: "", lengthTo: "" } : {}),
    dataType: isSegment ? "genome" : bookmark.dataType,
    virusTypes: bookmark.virusTypes.filter(isVirusType),
    accessions: bookmark.accessions,
    advanced: withFirstRowAnd(criteria.rows),
    showAdvanced: bookmark.showAdvanced,
  });
  // The form hides State unless the United States is a chosen country, and `applyFluChange` then empties it.
  const droppedState = (fields.stateProvince ?? "").trim() !== "" && state.stateProvince === "";
  const notice = [
    isSegment ? fluSegmentBookmarkNotice : undefined,
    droppedLength ? fluSegmentLengthNotice : undefined,
    droppedState ? fluStateNotice : undefined,
    criteria.valuesDropped ? fluCriteriaTypeNotice : undefined,
    criteria.capped ? fluRowsCappedNotice() : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" ");
  return notice === "" ? { state } : { state, notice };
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

function hashOf(params: URLSearchParams): string {
  const query = toQueryString(params);
  return query === "" ? "" : `#${query}`;
}

/**
 * The hash to write for `state`, keeping the other params of `currentHash` and
 * dropping `fluReturn`. It is `""` when nothing is left to write, else it starts
 * with `#`. The default state writes no `fluSearch`. A state whose hash would be
 * longer than `maxFluHashLength` is not written either: `tooLarge` is true and
 * `hash` is `currentHash` without `fluSearch`.
 */
export function serializeFluHash(
  state: FluSearchState,
  currentHash = "",
): { hash: string; tooLarge: boolean } {
  const others = new URLSearchParams(stripHash(currentHash));
  others.delete(fluReturnParam);
  others.delete(fluSearchParam);
  if (isDefaultFluState(state)) return { hash: hashOf(others), tooLarge: false };

  const params = new URLSearchParams(stripHash(currentHash));
  params.delete(fluReturnParam);
  params.set(fluSearchParam, JSON.stringify(toPayload(state)));
  const hash = hashOf(params);
  if (hash.length > maxFluHashLength) return { hash: hashOf(others), tooLarge: true };
  return { hash, tooLarge: false };
}
