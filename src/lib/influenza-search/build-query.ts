/**
 * Turns the Influenza Search form state into the RQL of a DXKB list view (legacy
 * spec section 5). Pure: the same state always gives the same result.
 *
 * The genome target is flat RQL on `/genome` (no `genome(...)` wrapper), so every
 * clause is on a genome field and all of them are AND-ed. The protein target is
 * the feature list (`/feature`): the feature's own clauses (type, accession, gene,
 * product, protein length) AND-ed with ONE `genome(and(...))` join that holds
 * every genome filter. The RQL returned is the canonical form `validateRql`
 * writes (encoded values, quoted only when they hold whitespace or a colon), so a
 * bookmarked or shared list URL reads back unchanged.
 *
 * The state is expected to come from `applyFluChange`, as the form's always does:
 * it empties what a data type hides (a protein search has no "Complete genome
 * only" and no segments), so the builder does not read those for protein.
 */
import { DataApiValidationError } from "@/lib/data-api/resources";
import { maxRqlDepth, maxRqlInValues, maxRqlLength, validateRql } from "@/lib/data-api/rql";
import { formatInteger } from "@/lib/number-format";
import { featureListHref, genomeListHref } from "@/lib/views/hrefs";
import { escapeRqlValue, rqlAnd, rqlAnyOf, rqlEq } from "@/lib/views/rql";

import { parseAccessions } from "./accessions";
import {
  advancedRowsClause,
  collectionDateClause,
  fluDateErrors,
  submissionDateClause,
} from "./dates";
import { fluSegmentNumbers, fluTaxonIds } from "./options";
import { rangeBounds, rangeClause } from "./range";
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
 * `field` equals the trimmed `value`; blank gives nothing. `rqlEq` escapes only
 * `, ( )`. A value goes through `encodeURIComponent` first, so a `%`, a quote or
 * a backslash in it (a strain name, an isolation source) is decoded back by the
 * validator instead of breaking the clause. A `*` stays raw, and a `?` (`%3F`)
 * is read as a wildcard upstream: the callers that must not search by wildcard
 * reject both before they get here. The option lists' scopes (`option-lists.ts`)
 * are written the same way, so a value scopes a list exactly as it filters.
 */
export function eqClause(field: string, value: string): string | undefined {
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
 * is a prefix search). `%3F`, which is what a `?` encodes to, is Solr's
 * single-character wildcard too (`upstreamRql`, `src/lib/data-api/rql.ts`, relies
 * on it), so `A?H5N1` is a pattern search. Either one is an error rather than a
 * silent broader search. The legacy page stripped `*`.
 */
function exactTextClause(
  field: string,
  label: string,
  value: string,
  errors: ErrorList,
): string | undefined {
  if (hasWildcard(value)) {
    errors.push(`${label} cannot contain '*' or '?'.`);
    return undefined;
  }
  return eqClause(field, value);
}

/** Whether the Data API would read `value` as a pattern: `*` or the single-character `?`. */
function hasWildcard(value: string): boolean {
  return value.includes("*") || value.includes("?");
}

/** The accessions on the genome's `genbank_accessions`; a protein search also matches them on the feature. */
function accessionClause(accessions: readonly string[], errors: ErrorList): string | undefined {
  let valid = true;
  if (accessions.some(hasWildcard)) {
    errors.push("Accessions cannot contain '*' or '?'.");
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

/**
 * The shared genome filters, in the legacy order (taxon through passage).
 * `accessions` is `parseAccessions(state.accessions)`, parsed once by the caller,
 * which also needs it. The date clauses are built only when `datesValid` (no
 * `fluDateErrors`): they assume well-formed dates.
 */
function sharedGenomeClauses(
  state: FluSearchState,
  errors: ErrorList,
  datesValid: boolean,
  accessions: readonly string[],
): string[] {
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
    datesValid
      ? collectionDateClause(
          state.collectionDateFrom.trim(),
          state.collectionDateTo.trim(),
          state.fullCollectionDate,
        )
      : undefined,
    eqClause("season", state.season),
    state.excludeDeprecated ? "ne(genome_status,Deprecated)" : undefined,
    exactTextClause("genome_name", "Strain name", state.strainName, errors),
    accessionClause(accessions, errors),
    exactTextClause("bioproject_accession", "BioProject", state.bioproject, errors),
    datesValid
      ? submissionDateClause(state.submissionDateFrom.trim(), state.submissionDateTo.trim())
      : undefined,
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

/**
 * A length range's bounds, as the digits to write: `undefined` when a bound is
 * not a whole number or From is greater than To (the error pushed, under `label`).
 */
function lengthBounds(
  label: string,
  state: FluSearchState,
  errors: ErrorList,
): { from?: string; to?: string } | undefined {
  const errorCount = errors.length;
  const from = wholeNumber(`${label} From`, state.lengthFrom, errors);
  const to = wholeNumber(`${label} To`, state.lengthTo, errors);
  if (errors.length > errorCount) return undefined;
  if (from !== undefined && to !== undefined && Number(from) > Number(to)) {
    errors.push(`${label} From must not be greater than To.`);
    return undefined;
  }
  return { from, to };
}

/** Skipped while "Complete genome only" is on: the form empties and disables the inputs. */
function lengthClause(state: FluSearchState, errors: ErrorList): string | undefined {
  if (state.completeGenome) return undefined;
  const bounds = lengthBounds("Genome length", state, errors);
  return bounds === undefined ? undefined : rangeClause("genome_length", bounds.from, bounds.to);
}

/** The genome must hold every selected segment, so each is its own AND-ed clause. */
function segmentClauses(state: FluSearchState): string[] {
  return state.segments.map((segment) =>
    inClause("segment", [segment, String(fluSegmentNumbers[segment])]),
  );
}

/**
 * How deep the expressions in `rql` nest, counting the outermost as 1: the
 * deepest parenthesis level. Only for clauses whose values carry no raw
 * parentheses and no `in(...)` list (the additional-criteria clause: every value
 * is percent-encoded), where each level is one operand of the validator's depth.
 */
function nestingDepth(rql: string): number {
  let depth = 0;
  let deepest = 0;
  for (const char of rql) {
    if (char === "(") deepest = Math.max(deepest, ++depth);
    else if (char === ")") depth -= 1;
  }
  return deepest;
}

/**
 * Each change between AND and OR in the rows nests the clause one level deeper,
 * and the validator caps nesting. `enclosingLevels` is how many expressions the
 * clause sits inside, the outermost at the validator's depth 0: 1 on a genome
 * search (the top `and(...)`, there because the taxon clause always is), 3 on a
 * protein search (the top `and(...)`, `genome(...)` and the join's `and(...)`).
 * So its own depth may reach `maxRqlDepth + 1 - enclosingLevels`; deeper is
 * reported here instead of the validator's generic "RQL nesting is too deep."
 */
function advancedDepthError(advanced: string | undefined, enclosingLevels: number): string | undefined {
  if (advanced === undefined || nestingDepth(advanced) <= maxRqlDepth + 1 - enclosingLevels) return undefined;
  return "Too many alternating AND/OR criteria rows; remove some, or put rows with the same operator next to each other.";
}

/** `advancedDepthError`'s `enclosingLevels` on a genome search: the top `and(...)`. */
const genomeSearchLevels = 1;

/** And on a protein search: the top `and(...)`, `genome(...)` and the join's `and(...)`. */
const proteinSearchLevels = 3;

function tooLongError(length: number): string {
  return `This search is ${formatInteger(length)} characters long and the limit is ${formatInteger(maxRqlLength)}. Remove some filters or accessions.`;
}

/**
 * Checks the assembled RQL against the validator and its length limit, and
 * opens it as `target`'s list. The validator's own message is the error.
 */
function finishSearch(target: "genome" | "feature", assembled: string): FluSearchResult {
  if (assembled.length > maxRqlLength) return { ok: false, errors: [tooLongError(assembled.length)] };

  try {
    const rql = validateRql(target === "genome" ? "genome" : "genome_feature", assembled);
    // Encoding can lengthen the canonical form, and the list page parses that one.
    if (rql.length > maxRqlLength) return { ok: false, errors: [tooLongError(rql.length)] };
    const href = target === "genome" ? genomeListHref({ rql }) : featureListHref({ rql });
    return { ok: true, target, rql, href };
  } catch (error) {
    if (error instanceof DataApiValidationError) return { ok: false, errors: [error.message] };
    throw error;
  }
}

function buildGenomeSearch(state: FluSearchState): FluSearchResult {
  // The errors come in this order: the dates and additional criteria, the shared
  // filters, the length, the nesting depth. While there are date or criteria
  // errors, no date clause and no criteria clause is built (they assume well-formed values).
  const errors: ErrorList = fluDateErrors(state);
  const datesValid = errors.length === 0;
  const advanced = datesValid ? advancedRowsClause(state.advanced) : undefined;
  const clauses = [
    ...sharedGenomeClauses(state, errors, datesValid, parseAccessions(state.accessions)),
    state.completeGenome ? "eq(genome_status,Complete)" : undefined,
    lengthClause(state, errors),
    ...segmentClauses(state),
    advanced,
  ].filter(isDefined);
  const depthError = advancedDepthError(advanced, genomeSearchLevels);
  if (depthError !== undefined) errors.push(depthError);
  if (errors.length > 0) return { ok: false, errors };
  return finishSearch("genome", rqlAnd(...clauses));
}

/** The CDS and mature peptide features: the legacy protein search's records. */
const proteinFeatureTypes = ["CDS", "mat_peptide"];

/**
 * The protein (feature) search, in the legacy order (legacy spec 5.1): feature
 * type, the feature's own accession, one `genome(...)` join holding every genome
 * filter and the additional criteria (which name genome fields), then gene,
 * product and `aa_length` on the feature. The accessions match both the
 * feature's `accession` and its genome's `genbank_accessions`, as in the legacy
 * page. There is no Complete-status or segment clause: `applyFluChange` empties
 * both for a protein search, and the form hides their controls.
 */
function buildProteinSearch(state: FluSearchState): FluSearchResult {
  const errors: ErrorList = fluDateErrors(state);
  const datesValid = errors.length === 0;
  const advanced = datesValid ? advancedRowsClause(state.advanced) : undefined;
  const accessions = parseAccessions(state.accessions);
  const genomeClauses = [...sharedGenomeClauses(state, errors, datesValid, accessions), advanced].filter(isDefined);
  const length = lengthBounds("Protein length", state, errors);
  const depthError = advancedDepthError(advanced, proteinSearchLevels);
  if (depthError !== undefined) errors.push(depthError);
  if (errors.length > 0) return { ok: false, errors };

  // The accessions passed `accessionClause`'s checks, or the search stopped above.
  const clauses = [
    inClause("feature_type", proteinFeatureTypes),
    oneOrManyClause("accession", accessions),
    `genome(${rqlAnd(...genomeClauses)})`,
    eqClause("gene", state.gene),
    eqClause("product", state.product),
    ...rangeBounds("aa_length", length?.from, length?.to),
  ].filter(isDefined);
  return finishSearch("feature", rqlAnd(...clauses));
}

export function buildInfluenzaSearch(state: FluSearchState): FluSearchResult {
  switch (state.dataType) {
    case "genome":
      return buildGenomeSearch(state);
    case "segment":
      return { ok: false, errors: ["Segment / sequence search is not available in DXKB yet."] };
    case "protein":
      return buildProteinSearch(state);
  }
}
