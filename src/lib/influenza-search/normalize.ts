/**
 * The legacy form's clears and visibility rules (legacy spec sections 3.2 to
 * 3.4), as pure functions over `FluSearchState`. `applyFluChange` merges a patch
 * and enforces every rule on the result, so the same state always normalizes to
 * itself and a field the form hides never reaches the query.
 */
import { fluSegments } from "./options";
import {
  fluVirusTypes,
  maxMultiSelect,
  type FluSearchState,
  type FluSegment,
  type FluVirusType,
} from "./types";

export interface FluFieldVisibility {
  /** The Subtype accordion: shown for influenza A or B. */
  subtypeSection: boolean;
  /** The H / N / Full subtype row. */
  fluA: boolean;
  /** The influenza B subtype row. */
  fluB: boolean;
  /** The NA (6) segment box: C and D have no NA segment. */
  naSegment: boolean;
  segmentsSection: boolean;
  proteinSection: boolean;
  sequenceStatus: boolean;
  /** The "Complete genome only" checkbox. */
  completeGenome: boolean;
  /** The length inputs are disabled (and empty) while "Complete genome only" is on. */
  lengthDisabled: boolean;
  /** The State select: shown only while the United States is a chosen country. */
  state: boolean;
  h1: boolean;
  h3: boolean;
  h5: boolean;
  /** The clade row; false when H1, H3 and H5 are all hidden. */
  clades: boolean;
}

const northAmerica = "north america";
const unitedStatesNames = ["usa", "united states"];

/** Drops empties and duplicates, keeps order, and stops at `maxMultiSelect`. */
function cappedList(values: readonly string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    if (value === "" || result.includes(value)) continue;
    result.push(value);
    if (result.length === maxMultiSelect) break;
  }
  return result;
}

/** Canonical A, B, C, D order, never empty. */
function normalizedVirusTypes(virusTypes: readonly FluVirusType[]): FluVirusType[] {
  const selected = fluVirusTypes.filter((type) => virusTypes.includes(type));
  return selected.length > 0 ? selected : ["A"];
}

/** Display order, no duplicates, and no NA unless A or B is selected. */
function normalizedSegments(segments: readonly FluSegment[], hasNaSegment: boolean): FluSegment[] {
  return fluSegments.filter(
    (segment) => segments.includes(segment) && (hasNaSegment || segment !== "NA"),
  );
}

/**
 * The H numbers a clade choice is judged against: the numbers read from the Full
 * Subtype values (a value that does not start with `H<digits>` counts for
 * nothing) when any is set, else the H Subtype numbers.
 */
function selectedHNumbers(state: FluSearchState): Set<number> {
  const raw =
    state.fullSubtype.length > 0
      ? state.fullSubtype.map((value) => /^H(\d+)/i.exec(value)?.[1])
      : state.haSubtype;
  const numbers = new Set<number>();
  for (const entry of raw) {
    const parsed = Number.parseInt(entry ?? "", 10);
    if (Number.isFinite(parsed)) numbers.add(parsed);
  }
  return numbers;
}

/**
 * State applies to the United States only (the State list is scoped to it, see
 * `option-lists.ts`), so the select shows only while a chosen country is the
 * United States, and then only for no continent or North America. The legacy
 * page also showed it while no country was chosen; DXKB does not.
 */
function stateProvinceVisible(state: FluSearchState): boolean {
  const continent = state.geographicGroup.trim().toLowerCase();
  if (continent !== "" && continent !== northAmerica) return false;
  return state.isolationCountry.some((country) =>
    unitedStatesNames.includes(country.trim().toLowerCase()),
  );
}

/** Expects a state `applyFluChange` returned (already normalized); it does not clean one up. */
export function fluFieldVisibility(state: FluSearchState): FluFieldVisibility {
  const fluA = state.virusTypes.includes("A");
  const fluB = state.virusTypes.includes("B");
  const isGenome = state.dataType === "genome";
  const isProtein = state.dataType === "protein";

  const hNumbers = selectedHNumbers(state);
  const unrestricted = hNumbers.size === 0;
  const h1 = fluA && (unrestricted || hNumbers.has(1));
  const h3 = fluA && (unrestricted || hNumbers.has(3));
  const h5 = fluA && (unrestricted || hNumbers.has(5));

  return {
    subtypeSection: fluA || fluB,
    fluA,
    fluB,
    naSegment: fluA || fluB,
    segmentsSection: !isProtein,
    proteinSection: isProtein,
    sequenceStatus: state.dataType === "segment",
    completeGenome: !isProtein,
    lengthDisabled: isGenome && state.completeGenome,
    state: stateProvinceVisible(state),
    h1,
    h3,
    h5,
    clades: h1 || h3 || h5,
  };
}

/** A caller that spreads an optional value into a patch must not erase the field with `undefined`. */
function withoutUndefined(patch: Partial<FluSearchState>): Partial<FluSearchState> {
  const entries: [string, unknown][] = Object.entries(patch);
  return Object.fromEntries(
    entries.filter(([, value]) => value !== undefined),
  ) as Partial<FluSearchState>;
}

/**
 * Merges `patch` into `state` and applies the legacy rules:
 *
 * - `virusTypes` is never empty (falls back to A) and stays in A, B, C, D order.
 *   Without A the H, N and Full subtypes and every clade field are empty; without
 *   B the influenza B subtype is empty; NA leaves `segments` unless A or B is on.
 * - Protein empties `segments` and `completeGenome`; any other type empties
 *   `gene` and `product`.
 * - "Complete genome only" on a genome search empties the length range.
 * - A clade field the H restriction hides is emptied, and so is `subclade`
 *   with its row: every clade field, Sub-clade included, goes with the row that
 *   hides it (the legacy form only hid a Sub-clade it kept, which kept
 *   filtering the search with no control to clear it).
 * - `stateProvince` is emptied while the State select is hidden, which is
 *   whenever the United States is not a chosen country (so removing it from the
 *   countries clears the state).
 * - A new `hostGroup` (or `geographicGroup`) empties `hostName` (or
 *   `isolationCountry`), unless the same patch sets them.
 * - Multi-selects hold at most `maxMultiSelect` distinct values.
 *
 * The result shares no array or row object with `state`.
 */
export function applyFluChange(
  state: FluSearchState,
  patch: Partial<FluSearchState>,
): FluSearchState {
  const changes = withoutUndefined(patch);
  const merged: FluSearchState = { ...state, ...changes };

  const virusTypes = normalizedVirusTypes(merged.virusTypes);
  const fluA = virusTypes.includes("A");
  const fluB = virusTypes.includes("B");
  const isProtein = merged.dataType === "protein";

  const clearHostNames = changes.hostName === undefined && merged.hostGroup !== state.hostGroup;
  const clearCountries =
    changes.isolationCountry === undefined && merged.geographicGroup !== state.geographicGroup;

  const next: FluSearchState = {
    ...merged,
    virusTypes,
    hostName: clearHostNames ? [] : cappedList(merged.hostName),
    isolationCountry: clearCountries ? [] : cappedList(merged.isolationCountry),
    haSubtype: fluA ? cappedList(merged.haSubtype) : [],
    naSubtype: fluA ? cappedList(merged.naSubtype) : [],
    fullSubtype: fluA ? cappedList(merged.fullSubtype) : [],
    fluBSubtype: fluB ? cappedList(merged.fluBSubtype) : [],
    segments: isProtein ? [] : normalizedSegments(merged.segments, fluA || fluB),
    completeGenome: isProtein ? false : merged.completeGenome,
    gene: isProtein ? merged.gene : "",
    product: isProtein ? merged.product : "",
    subclade: fluA ? merged.subclade : "",
    // No rule touches the rows, but a caller that pushes one must not edit the input's.
    advanced: merged.advanced.map((row) => ({ ...row })),
  };

  // Everything the visibility reads is final by now, so one pass settles the rest.
  const visible = fluFieldVisibility(next);
  return {
    ...next,
    h1CladeGlobal: visible.h1 ? next.h1CladeGlobal : "",
    h1CladeUs: visible.h1 ? next.h1CladeUs : "",
    h3Clade: visible.h3 ? next.h3Clade : "",
    h5Clade: visible.h5 ? next.h5Clade : "",
    subclade: visible.clades ? next.subclade : "",
    stateProvince: visible.state ? next.stateProvince : "",
    lengthFrom: visible.lengthDisabled ? "" : next.lengthFrom,
    lengthTo: visible.lengthDisabled ? "" : next.lengthTo,
  };
}
