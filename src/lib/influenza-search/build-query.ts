/**
 * Turns the Influenza Search form state into the RQL of a DXKB list view (legacy
 * spec section 5). Pure: the same state always gives the same result.
 *
 * The genome target is flat RQL on `/genome` (no `genome(...)` wrapper), so every
 * clause is on a genome field and all of them are AND-ed. The RQL returned is the
 * canonical form `validateRql` writes (encoded values, quoted only when they hold
 * whitespace or a colon), so a bookmarked or shared list URL reads back unchanged.
 */
import { DataApiValidationError } from "@/lib/data-api/resources";
import { maxRqlInValues, maxRqlLength, validateRql } from "@/lib/data-api/rql";
import { formatInteger } from "@/lib/number-format";
import { genomeListHref } from "@/lib/views/hrefs";
import { escapeRqlValue, rqlAnd, rqlAnyOf, rqlEq } from "@/lib/views/rql";

import { parseAccessions } from "./accessions";
import { advancedRowClause, collectionDateClause, submissionDateClause } from "./dates";
import { fluSegmentNumbers, fluTaxonIds } from "./options";
import { rangeClause } from "./range";
import { fluVirusTypes, type FluSearchState } from "./types";

export type FluSearchResult =
  | { ok: true; target: "genome" | "feature"; rql: string; href: string }
  | { ok: false; errors: string[] };

/** The reason a search that would otherwise open is not built, shown beside the form. */
type ErrorList = string[];

function isDefined(clause: string | undefined): clause is string {
  return clause !== undefined;
}

/** The non-blank values, trimmed. */
function filled(values: readonly string[]): string[] {
  return values.map((value) => value.trim()).filter((value) => value !== "");
}

/**
 * `rqlEq` escapes only `, ( )`. A value goes through `encodeURIComponent` first,
 * so a `%`, a quote or a backslash in it (a strain name, an isolation source) is
 * decoded back by the validator instead of breaking the clause.
 */
function eqClause(field: string, value: string): string | undefined {
  const text = value.trim();
  return text === "" ? undefined : rqlEq(field, encodeURIComponent(text));
}

/** One `eq` per value, OR-ed when there are several. */
function anyOfClause(field: string, values: readonly string[]): string | undefined {
  const clauses = filled(values).map((value) => eqClause(field, value)).filter(isDefined);
  return clauses.length === 0 ? undefined : rqlAnyOf(clauses);
}

/** `in(field,(a,b))`, each value encoded like `eqClause`'s. */
function inClause(field: string, values: readonly string[]): string {
  const encoded = values.map((value) => escapeRqlValue(encodeURIComponent(value)));
  return `in(${field},(${encoded.join(",")}))`;
}

/** `eq` for one value, `in` for several. */
function oneOrManyClause(field: string, values: readonly string[]): string | undefined {
  if (values.length === 0) return undefined;
  return values.length === 1 ? eqClause(field, values[0]) : inClause(field, values);
}

function taxonClause(state: FluSearchState, errors: ErrorList): string | undefined {
  const ids = fluVirusTypes
    .filter((type) => state.virusTypes.includes(type))
    .map((type) => String(fluTaxonIds[type]));
  if (ids.length === 0) {
    errors.push("Select at least one virus type.");
    return undefined;
  }
  return oneOrManyClause("taxon_lineage_ids", ids);
}

/** Influenza A only, and only while no full subtype is chosen: a full subtype already says H and N. */
function hnClauses(state: FluSearchState): (string | undefined)[] {
  if (!state.virusTypes.includes("A") || filled(state.fullSubtype).length > 0) return [];
  return [anyOfClause("h_type", state.haSubtype), anyOfClause("n_type", state.naSubtype)];
}

function cladeClauses(state: FluSearchState): (string | undefined)[] {
  return [
    eqClause("h1_clade_global", state.h1CladeGlobal),
    eqClause("h1_clade_us", state.h1CladeUs),
    eqClause("h3_clade", state.h3Clade),
    eqClause("h5_clade", state.h5Clade),
    eqClause("subclade", state.subclade),
  ];
}

/** Influenza A full subtypes and influenza B subtypes share the `subtype` field, so they are one OR. */
function subtypeClause(state: FluSearchState): string | undefined {
  const fluA = state.virusTypes.includes("A") ? state.fullSubtype : [];
  const fluB = state.virusTypes.includes("B") ? state.fluBSubtype : [];
  return anyOfClause("subtype", [...fluA, ...fluB]);
}

/**
 * A free-text value is one exact value. `encodeURIComponent` leaves `*` raw, and
 * the Data API reads it as a wildcard (a lone `*` matches every genome, `A/swine*`
 * is a prefix search), so a `*` is an error rather than a silent broader search.
 * The legacy page stripped it.
 */
function exactTextClause(
  field: string,
  label: string,
  value: string,
  errors: ErrorList,
): string | undefined {
  if (value.includes("*")) {
    errors.push(`${label} cannot contain '*'.`);
    return undefined;
  }
  return eqClause(field, value);
}

function accessionClause(state: FluSearchState, errors: ErrorList): string | undefined {
  const accessions = parseAccessions(state.accessions);
  let valid = true;
  if (accessions.some((accession) => accession.includes("*"))) {
    errors.push("Accessions cannot contain '*'.");
    valid = false;
  }
  if (accessions.length > maxRqlInValues) {
    errors.push(
      `Too many accessions: ${formatInteger(accessions.length)} given, at most ${formatInteger(maxRqlInValues)} can be searched at once.`,
    );
    valid = false;
  }
  return valid ? oneOrManyClause("genbank_accessions", accessions) : undefined;
}

/** The shared genome filters, in the legacy order (taxon through passage). */
function sharedGenomeClauses(state: FluSearchState, errors: ErrorList): string[] {
  return [
    taxonClause(state, errors),
    ...hnClauses(state),
    ...cladeClauses(state),
    subtypeClause(state),
    eqClause("host_group", state.hostGroup),
    anyOfClause("host_common_name", state.hostName),
    eqClause("geographic_group", state.geographicGroup),
    anyOfClause("isolation_country", state.isolationCountry),
    eqClause("state_province", state.stateProvince),
    collectionDateClause(
      state.collectionDateFrom.trim(),
      state.collectionDateTo.trim(),
      state.fullCollectionDate,
    ),
    eqClause("season", state.season),
    state.excludeDeprecated ? "ne(genome_status,Deprecated)" : undefined,
    exactTextClause("genome_name", "Strain name", state.strainName, errors),
    accessionClause(state, errors),
    exactTextClause("bioproject_accession", "BioProject", state.bioproject, errors),
    submissionDateClause(state.submissionDateFrom.trim(), state.submissionDateTo.trim()),
    eqClause("isolation_source", state.isolationSource),
    eqClause("passage", state.passage),
  ].filter(isDefined);
}

/** A whole number, as the digits to write; blank gives nothing, anything else an error. */
function wholeNumber(label: string, text: string, errors: ErrorList): string | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const number = Number.parseInt(trimmed, 10);
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(number)) {
    errors.push(`${label} must be a whole number.`);
    return undefined;
  }
  return String(number);
}

/** Skipped while "Complete genome only" is on: the form empties and disables the inputs. */
function lengthClause(state: FluSearchState, errors: ErrorList): string | undefined {
  if (state.completeGenome) return undefined;
  const from = wholeNumber("Genome length From", state.lengthFrom, errors);
  const to = wholeNumber("Genome length To", state.lengthTo, errors);
  if (from !== undefined && to !== undefined && Number(from) > Number(to)) {
    errors.push("Genome length From must not be greater than To.");
    return undefined;
  }
  return rangeClause("genome_length", from, to);
}

/** The genome must hold every selected segment, so each is its own AND-ed clause. */
function segmentClauses(state: FluSearchState): string[] {
  return state.segments.map((segment) =>
    inClause("segment", [segment, String(fluSegmentNumbers[segment])]),
  );
}

function tooLongError(length: number): string {
  return `This search is ${formatInteger(length)} characters long and the limit is ${formatInteger(maxRqlLength)}. Remove some filters or accessions.`;
}

function buildGenomeSearch(state: FluSearchState): FluSearchResult {
  const errors: ErrorList = [];
  const clauses = [
    ...sharedGenomeClauses(state, errors),
    state.completeGenome ? "eq(genome_status,Complete)" : undefined,
    lengthClause(state, errors),
    ...segmentClauses(state),
    ...state.advanced.map(advancedRowClause),
  ].filter(isDefined);
  if (errors.length > 0) return { ok: false, errors };

  const assembled = rqlAnd(...clauses);
  if (assembled.length > maxRqlLength) return { ok: false, errors: [tooLongError(assembled.length)] };

  try {
    const rql = validateRql("genome", assembled);
    // Encoding can lengthen the canonical form, and the list page parses that one.
    if (rql.length > maxRqlLength) return { ok: false, errors: [tooLongError(rql.length)] };
    return { ok: true, target: "genome", rql, href: genomeListHref({ rql }) };
  } catch (error) {
    if (error instanceof DataApiValidationError) return { ok: false, errors: [error.message] };
    throw error;
  }
}

export function buildInfluenzaSearch(state: FluSearchState): FluSearchResult {
  switch (state.dataType) {
    case "genome":
      return buildGenomeSearch(state);
    case "segment":
      return { ok: false, errors: ["Segment / sequence search is not available in DXKB yet."] };
    case "protein":
      // Task 10 replaces this with the genome(...)-wrapped feature search.
      return { ok: false, errors: ["Protein search is not implemented yet."] };
  }
}
