/**
 * Where each facet-driven option list of the Influenza Search form comes from:
 * the Data API resource and field it counts, the RQL scope, and how its values
 * are cleaned. Pure; `useInfluenzaOptions` runs the requests.
 *
 * The lists do not follow the selected virus types (so toggling A or B does not
 * refetch, and Season shows every season). Two re-scope by a form field, as in
 * the legacy page: Host by Host Group and Country by Continent. State has a fixed
 * scope: the United States, the only country whose states the form searches (the
 * select shows only while the United States is a chosen country).
 */
import type { CollectionRequest, FacetBucket } from "@/lib/data-api/types";
import { maxFacetLimit } from "@/lib/data-api/types";
import { rqlAnd } from "@/lib/views/rql";

import { eqClause } from "./build-query";
import {
  cleanCountryOptions,
  cleanFacetOptions,
  cleanSubtypeOptions,
  type FluOption,
} from "./option-cleanup";
import type { FluFieldVisibility } from "./normalize";
import { fluTaxonIds } from "./options";
import type { FluSearchState } from "./types";

export type { FluOption } from "./option-cleanup";

/** The keys of `useInfluenzaOptions`' result: a form field each, `gene` and `product` for protein searches only. */
export const fluOptionKeys = [
  "fullSubtype",
  "fluBSubtype",
  "geographicGroup",
  "isolationCountry",
  "stateProvince",
  "hostName",
  "season",
  "h1CladeGlobal",
  "h1CladeUs",
  "h3Clade",
  "h5Clade",
  "subclade",
  "isolationSource",
  "passage",
  "gene",
  "product",
] as const;

export type FluOptionKey = (typeof fluOptionKeys)[number];

/** One list as the form reads it: `error` is the real, condensed message, never an empty `options` standing in for a failure. */
export interface FluOptionList {
  options: FluOption[];
  isLoading: boolean;
  error: string | null;
  /** Reads this list again (only this one); a no-op for a list that is not read. */
  retry: () => void;
  /** A `retry` is running: the list still holds its `error`, and shows it until the read answers. */
  retrying: boolean;
}

export type FluOptions = Record<FluOptionKey, FluOptionList>;

/**
 * A record holding `read(key)` for every key (a `FluOptions` when `read` gives
 * lists). Each key is written out, not looped over `fluOptionKeys`
 * (`Object.fromEntries` types its result as a plain string-keyed record, which
 * takes a cast to become one), so a key added to `fluOptionKeys` without a line
 * here fails to compile.
 */
export function mapFluOptions<T>(read: (key: FluOptionKey) => T): Record<FluOptionKey, T> {
  return {
    fullSubtype: read("fullSubtype"),
    fluBSubtype: read("fluBSubtype"),
    geographicGroup: read("geographicGroup"),
    isolationCountry: read("isolationCountry"),
    stateProvince: read("stateProvince"),
    hostName: read("hostName"),
    season: read("season"),
    h1CladeGlobal: read("h1CladeGlobal"),
    h1CladeUs: read("h1CladeUs"),
    h3Clade: read("h3Clade"),
    h5Clade: read("h5Clade"),
    subclade: read("subclade"),
    isolationSource: read("isolationSource"),
    passage: read("passage"),
    gene: read("gene"),
    product: read("product"),
  };
}

type FluOptionResource = "genome" | "genome_feature";

type FluOptionScope =
  | "flu"
  | "fluA"
  | "fluB"
  | "hostGroup"
  | "continent"
  | "unitedStates"
  | "protein";

interface FluOptionSource {
  resource: FluOptionResource;
  /** The field whose values are counted. */
  field: string;
  scope: FluOptionScope;
  clean: (options: readonly FluOption[]) => FluOption[];
}

export const fluOptionSources: Readonly<Record<FluOptionKey, FluOptionSource>> = {
  fullSubtype: { resource: "genome", field: "subtype", scope: "fluA", clean: cleanSubtypeOptions },
  fluBSubtype: { resource: "genome", field: "subtype", scope: "fluB", clean: cleanFacetOptions },
  geographicGroup: { resource: "genome", field: "geographic_group", scope: "flu", clean: cleanFacetOptions },
  isolationCountry: { resource: "genome", field: "isolation_country", scope: "continent", clean: cleanCountryOptions },
  stateProvince: { resource: "genome", field: "state_province", scope: "unitedStates", clean: cleanFacetOptions },
  hostName: { resource: "genome", field: "host_common_name", scope: "hostGroup", clean: cleanFacetOptions },
  season: { resource: "genome", field: "season", scope: "flu", clean: cleanFacetOptions },
  h1CladeGlobal: { resource: "genome", field: "h1_clade_global", scope: "fluA", clean: cleanFacetOptions },
  h1CladeUs: { resource: "genome", field: "h1_clade_us", scope: "fluA", clean: cleanFacetOptions },
  h3Clade: { resource: "genome", field: "h3_clade", scope: "fluA", clean: cleanFacetOptions },
  h5Clade: { resource: "genome", field: "h5_clade", scope: "fluA", clean: cleanFacetOptions },
  subclade: { resource: "genome", field: "subclade", scope: "fluA", clean: cleanFacetOptions },
  isolationSource: { resource: "genome", field: "isolation_source", scope: "flu", clean: cleanFacetOptions },
  passage: { resource: "genome", field: "passage", scope: "flu", clean: cleanFacetOptions },
  gene: { resource: "genome_feature", field: "gene", scope: "protein", clean: cleanFacetOptions },
  product: { resource: "genome_feature", field: "product", scope: "protein", clean: cleanFacetOptions },
};

const idFields = {
  genome: "genome_id",
  genome_feature: "feature_id",
} as const satisfies Record<FluOptionResource, string>;

/**
 * Buckets asked of every list: above the longest one (about 3,400 distinct
 * isolation sources) so no list is cut, and a field with few values costs no
 * more for the room.
 */
export const fluOptionFacetLimit = maxFacetLimit;

const fluLineageClause = `in(taxon_lineage_ids,(${Object.values(fluTaxonIds).join(",")}))`;

/**
 * How the Data API stores the United States in `isolation_country`. It has no
 * "United States" value; the Country list only labels `USA` that way (see
 * `cleanCountryOptions`).
 */
const unitedStatesCountry = "USA";

/**
 * A feature has no `taxon_lineage_ids`, so protein lists match its `taxon_id`
 * exactly, on the species ids plus the three legacy genus-level ids the legacy
 * page matched (the same 42 genes and 191 products it listed).
 */
const fluFeatureTaxonIds = [11320, fluTaxonIds.A, 11520, fluTaxonIds.B, 11552, fluTaxonIds.C, fluTaxonIds.D];

const proteinScopeClause = rqlAnd(
  `in(taxon_id,(${fluFeatureTaxonIds.join(",")}))`,
  "in(feature_type,(CDS,mat_peptide))",
);

/** The group, or nothing when the form's select is on "Any". */
function withValue(base: string, field: string, value: string): string {
  const clause = eqClause(field, value);
  return clause === undefined ? base : rqlAnd(base, clause);
}

function scopeRql(scope: FluOptionScope, state: FluSearchState): string {
  switch (scope) {
    case "flu":
      return fluLineageClause;
    case "fluA":
      return `eq(taxon_lineage_ids,${String(fluTaxonIds.A)})`;
    case "fluB":
      return `eq(taxon_lineage_ids,${String(fluTaxonIds.B)})`;
    case "hostGroup":
      return withValue(fluLineageClause, "host_group", state.hostGroup);
    case "continent":
      return withValue(fluLineageClause, "geographic_group", state.geographicGroup);
    case "unitedStates":
      return withValue(fluLineageClause, "isolation_country", unitedStatesCountry);
    case "protein":
      return proteinScopeClause;
  }
}

/**
 * The data-type half of whether a list is read: the protein-only lists are not
 * read for a genome search, so they cost no request. `fluOptionShown` adds the
 * other half, whether the form shows the list's control.
 */
export function fluOptionEnabled(key: FluOptionKey, state: FluSearchState): boolean {
  return fluOptionSources[key].scope !== "protein" || state.dataType === "protein";
}

/**
 * Whether the form shows the list's control, so the list is worth a request
 * (`useInfluenzaOptions` reads only these). The legacy page read every list on
 * load (14 facet reads); the others wait until their control appears. `visible`
 * is `fluFieldVisibility(state)`, passed in so a caller asking about every list
 * computes it once.
 */
export function fluOptionShown(
  key: FluOptionKey,
  state: FluSearchState,
  visible: FluFieldVisibility,
): boolean {
  switch (key) {
    case "fullSubtype":
      return visible.fluA;
    case "h1CladeGlobal":
    case "h1CladeUs":
      return visible.h1;
    case "h3Clade":
      return visible.h3;
    case "h5Clade":
      return visible.h5;
    case "subclade":
      return visible.clades;
    case "fluBSubtype":
      return visible.fluB;
    case "stateProvince":
      return visible.state;
    case "isolationSource":
    case "passage":
      return state.showAdvanced;
    case "geographicGroup":
    case "isolationCountry":
    case "hostName":
    case "season":
    case "gene":
    case "product":
      return fluOptionEnabled(key, state);
  }
}

export interface FluOptionRequest {
  resource: FluOptionResource;
  request: Omit<CollectionRequest, "operation">;
}

/** One read per list, so a failed list does not take the others with it. */
export function fluOptionRequest(key: FluOptionKey, state: FluSearchState): FluOptionRequest {
  const source = fluOptionSources[key];
  return {
    resource: source.resource,
    request: {
      rql: scopeRql(source.scope, state),
      pageSize: 1,
      fields: [idFields[source.resource]],
      facets: [source.field],
      facetLimit: fluOptionFacetLimit,
    },
  };
}

/** The cleaned options of a list, from the buckets its read returned. */
export function fluOptionsFromBuckets(
  key: FluOptionKey,
  buckets: readonly FacetBucket[] | undefined,
): FluOption[] {
  const options = (buckets ?? []).map((bucket) => ({
    value: String(bucket.value),
    count: bucket.count,
  }));
  return fluOptionSources[key].clean(options);
}
