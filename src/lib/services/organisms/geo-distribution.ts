import {
  compactGeoDistribution,
  encodeGeoMap,
  expandGeoDistribution,
  geoTooltipBreakdownLimit,
  isCompactGeoDistribution,
  isUsCountyKey,
  topBreakdownEntries,
  usStateTopologyNames,
  type CompactGeoDistribution,
  type CompactGeoEntry,
} from "@/components/organisms/geo-distribution/compact-geo";
import { formatUserFacingErrorMessage } from "@/lib/utils";

import { describeGenomeScope, type GenomeScope } from "./genome-scope";
import type {
  OrganismFetchOptions,
  OrganismGeoDistribution,
  OrganismGeoLocationMeta,
} from "./types";
import {
  buildGenomeGeoFacetUrl,
  buildGenomeGeoPivot3Url,
  buildGenomeGeoPivotUrl,
  fetchCachedGenomeFacet,
  fetchOrganismSolrJson,
  getBvBrcWebsiteApiBaseUrl,
  parseSolrFacetList,
  parseSolrFacetPivot,
  parseSolrFacetPivot3,
  sharedCountryFacetFetchLimit,
} from "./utils";

export {
  compactGeoDistribution,
  expandGeoDistribution,
  geoTooltipBreakdownLimit,
  isCompactGeoDistribution,
  topBreakdownEntries,
  usStateTopologyNames,
  type CompactGeoDistribution,
  type CompactGeoEntry,
};

const stateLimit = 1000;
const countyLimit = 1000;

export type GeoDetailsView = "all" | "world" | "us" | "state";

function facetListToMap(list: { name: string; count: number }[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const item of list) {
    if (item.name && item.count > 0) map[item.name] = item.count;
  }
  return map;
}

async function fetchCountryCounts(
  baseUrl: string,
  scope: GenomeScope,
  signal: AbortSignal | undefined,
): Promise<Record<string, number>> {
  const list = await fetchCachedGenomeFacet(
    baseUrl,
    scope,
    "isolation_country",
    sharedCountryFacetFetchLimit,
    signal,
  );
  return facetListToMap(list);
}

async function fetchField(
  baseUrl: string,
  scope: GenomeScope,
  field: string,
  limit: number | undefined,
  signal: AbortSignal | undefined,
): Promise<Record<string, number>> {
  const url = buildGenomeGeoFacetUrl(baseUrl, scope, field, limit);
  const payload = await fetchOrganismSolrJson(url, { source: `genome ${field} facet` }, signal);
  return facetListToMap(parseSolrFacetList(payload, field));
}

async function fetchPivot(
  baseUrl: string,
  scope: GenomeScope,
  primary: string,
  secondary: string,
  limit: number | undefined,
  signal: AbortSignal | undefined,
): Promise<Record<string, Record<string, number>>> {
  const url = buildGenomeGeoPivotUrl(baseUrl, scope, primary, secondary, limit);
  const payload = await fetchOrganismSolrJson(
    url,
    { source: `genome ${primary},${secondary} pivot` },
    signal,
  );
  return parseSolrFacetPivot(payload, `${primary},${secondary}`);
}

async function fetchPivotOrEmpty(
  baseUrl: string,
  scope: GenomeScope,
  primary: string,
  secondary: string,
  limit: number | undefined,
  signal: AbortSignal | undefined,
): Promise<Record<string, Record<string, number>>> {
  try {
    return await fetchPivot(baseUrl, scope, primary, secondary, limit, signal);
  } catch (err) {
    // AbortError must propagate so callers can short-circuit on cancellation.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    // Pivots are best-effort enrichment; log so an empty tooltip section is
    // distinguishable from missing data.
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[geo-distribution] pivot ${primary},${secondary} failed: ${message}`);
    return {};
  }
}

interface CountyPivotResult {
  pivot: Record<string, Record<string, number>>;
  /** Set when the pivot failed; the map says so instead of claiming there are no counties. */
  error?: string;
}

/** The state to county counts. Unlike the tooltip pivots, a failure is reported, not hidden. */
async function fetchCountyPivot(
  baseUrl: string,
  scope: GenomeScope,
  limit: number,
  signal: AbortSignal | undefined,
): Promise<CountyPivotResult> {
  try {
    return { pivot: await fetchPivot(baseUrl, scope, "state_province", "county", limit, signal) };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const error = formatUserFacingErrorMessage(err, "The county counts could not be loaded.");
    console.warn(`[geo-distribution] county pivot failed for ${describeGenomeScope(scope)}: ${error}`);
    return { pivot: {}, error };
  }
}

async function fetchPivot3OrEmpty(
  baseUrl: string,
  scope: GenomeScope,
  primary: string,
  secondary: string,
  tertiary: string,
  limit: number | undefined,
  signal: AbortSignal | undefined,
): Promise<Record<string, Record<string, Record<string, number>>>> {
  const url = buildGenomeGeoPivot3Url(baseUrl, scope, primary, secondary, tertiary, limit);
  try {
    const payload = await fetchOrganismSolrJson(
      url,
      { source: `genome ${primary},${secondary},${tertiary} pivot` },
      signal,
    );
    return parseSolrFacetPivot3(payload, `${primary},${secondary},${tertiary}`);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[geo-distribution] pivot ${primary},${secondary},${tertiary} failed: ${message}`);
    return {};
  }
}

function buildMeta(
  counts: Record<string, number>,
  genera: Record<string, Record<string, number>>,
  hosts: Record<string, Record<string, number>>,
): Record<string, OrganismGeoLocationMeta> {
  const meta: Record<string, OrganismGeoLocationMeta> = {};
  for (const [name, count] of Object.entries(counts)) {
    meta[name] = {
      count,
      genera: topBreakdownEntries(genera[name]),
      hosts: topBreakdownEntries(hosts[name]),
    };
  }
  return meta;
}

function buildCountyMaps(
  countyPivot: Record<string, Record<string, number>>,
  countyGenera: Record<string, Record<string, Record<string, number>>>,
): {
  countyData: Record<string, number>;
  countyMeta: Record<string, OrganismGeoLocationMeta>;
} {
  const countyData: Record<string, number> = {};
  const countyMeta: Record<string, OrganismGeoLocationMeta> = {};
  for (const [stateName, counties] of Object.entries(countyPivot)) {
    for (const [countyName, count] of Object.entries(counties)) {
      const key = `${stateName}|${countyName}`;
      countyData[key] = count;
      const generaForState = (countyGenera as Partial<typeof countyGenera>)[stateName];
      const generaForCounty = generaForState
        ? (generaForState as Partial<typeof generaForState>)[countyName]
        : undefined;
      countyMeta[key] = {
        count,
        genera: topBreakdownEntries(generaForCounty),
        hosts: {},
      };
    }
  }
  return { countyData, countyMeta };
}

async function fetchCountyDataWithGenera(
  baseUrl: string,
  scope: GenomeScope,
  signal: AbortSignal | undefined,
): Promise<{
  countyResult: CountyPivotResult;
  countyGenera: Record<string, Record<string, Record<string, number>>>;
}> {
  // Pivot on state_province→county; a flat `county` facet would merge
  // same-named counties across states.
  const countyResult = await fetchCountyPivot(baseUrl, scope, countyLimit, signal);
  // Only run the expensive 3-level county→genus pivot when county rows exist.
  const hasCounties = Object.keys(countyResult.pivot).length > 0;
  const countyGenera = hasCounties
    ? await fetchPivot3OrEmpty(
        baseUrl,
        scope,
        "state_province",
        "county",
        "genus",
        countyLimit,
        signal,
      )
    : {};
  return { countyResult, countyGenera };
}

export async function fetchOrganismGeoDistribution(
  scope: GenomeScope,
  options: OrganismFetchOptions = {},
): Promise<OrganismGeoDistribution> {
  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  const { signal } = options;

  const [
    countryData,
    stateData,
    { countyResult, countyGenera },
    countryGenera,
    countryHosts,
    stateGenera,
    stateHosts,
  ] = await Promise.all([
    fetchCountryCounts(baseUrl, scope, signal),
    fetchField(baseUrl, scope, "state_province", stateLimit, signal),
    fetchCountyDataWithGenera(baseUrl, scope, signal),
    fetchPivotOrEmpty(baseUrl, scope, "isolation_country", "genus", undefined, signal),
    fetchPivotOrEmpty(baseUrl, scope, "isolation_country", "host_common_name", undefined, signal),
    fetchPivotOrEmpty(baseUrl, scope, "state_province", "genus", undefined, signal),
    fetchPivotOrEmpty(baseUrl, scope, "state_province", "host_common_name", undefined, signal),
  ]);

  const { countyData, countyMeta } = buildCountyMaps(countyResult.pivot, countyGenera);

  return {
    countryData,
    countryMeta: buildMeta(countryData, countryGenera, countryHosts),
    stateData,
    stateMeta: buildMeta(stateData, stateGenera, stateHosts),
    countyData,
    countyMeta,
    ...(countyResult.error ? { countyError: countyResult.error } : {}),
  };
}

/**
 * Fetches compact geographic details for a single view (`world`, `us`, `state`)
 * or all views (`all`), firing only the upstream Solr queries that view needs.
 */
export async function fetchOrganismGeoDetails(
  scope: GenomeScope,
  view: GeoDetailsView = "all",
  options: OrganismFetchOptions = {},
): Promise<CompactGeoDistribution> {
  if (view === "all") {
    return compactGeoDistribution(await fetchOrganismGeoDistribution(scope, options));
  }

  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  const { signal } = options;

  if (view === "world") {
    const [countryData, countryGenera, countryHosts] = await Promise.all([
      fetchCountryCounts(baseUrl, scope, signal),
      fetchPivotOrEmpty(baseUrl, scope, "isolation_country", "genus", undefined, signal),
      fetchPivotOrEmpty(baseUrl, scope, "isolation_country", "host_common_name", undefined, signal),
    ]);
    return {
      countries: encodeGeoMap(countryData, buildMeta(countryData, countryGenera, countryHosts)),
      states: {},
      counties: {},
    };
  }

  if (view === "us") {
    const [stateData, stateGenera, stateHosts] = await Promise.all([
      fetchField(baseUrl, scope, "state_province", stateLimit, signal),
      fetchPivotOrEmpty(baseUrl, scope, "state_province", "genus", undefined, signal),
      fetchPivotOrEmpty(baseUrl, scope, "state_province", "host_common_name", undefined, signal),
    ]);
    return {
      countries: {},
      states: encodeGeoMap(
        stateData,
        buildMeta(stateData, stateGenera, stateHosts),
        (name) => usStateTopologyNames.has(name),
      ),
      counties: {},
    };
  }

  const { countyResult, countyGenera } = await fetchCountyDataWithGenera(
    baseUrl,
    scope,
    signal,
  );
  const { countyData, countyMeta } = buildCountyMaps(countyResult.pivot, countyGenera);
  return {
    countries: {},
    states: {},
    counties: encodeGeoMap(countyData, countyMeta, isUsCountyKey),
    ...(countyResult.error ? { countyError: countyResult.error } : {}),
  };
}
