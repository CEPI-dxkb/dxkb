import type {
  OrganismGeoDistribution,
  OrganismGeoLocationMeta,
} from "@/lib/services/organisms/types";

/** Matches `MapTooltip`'s `maxBreakdownItems`: tooltips never render more than 3 entries. */
export const geoTooltipBreakdownLimit = 3;

/**
 * The 56 US states and territories present in `public/maps/states-10m.json`.
 * `state_province` holds up to 1,000 global regions so small US states are not
 * truncated by Solr, while the US choropleth and county drill-down only ever
 * render these topology features.
 */
export const usStateTopologyNames: ReadonlySet<string> = new Set([
  "Alabama",
  "Alaska",
  "American Samoa",
  "Arizona",
  "Arkansas",
  "California",
  "Colorado",
  "Commonwealth of the Northern Mariana Islands",
  "Connecticut",
  "Delaware",
  "District of Columbia",
  "Florida",
  "Georgia",
  "Guam",
  "Hawaii",
  "Idaho",
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Kentucky",
  "Louisiana",
  "Maine",
  "Maryland",
  "Massachusetts",
  "Michigan",
  "Minnesota",
  "Mississippi",
  "Missouri",
  "Montana",
  "Nebraska",
  "Nevada",
  "New Hampshire",
  "New Jersey",
  "New Mexico",
  "New York",
  "North Carolina",
  "North Dakota",
  "Ohio",
  "Oklahoma",
  "Oregon",
  "Pennsylvania",
  "Puerto Rico",
  "Rhode Island",
  "South Carolina",
  "South Dakota",
  "Tennessee",
  "Texas",
  "United States Virgin Islands",
  "Utah",
  "Vermont",
  "Virginia",
  "Washington",
  "West Virginia",
  "Wisconsin",
  "Wyoming",
]);

/**
 * Compact RSC/API wire representation for one geographic region.
 * Eliminates the `*Data` vs `*Meta[k].count` duplication and omits empty
 * trailing breakdown records.
 */
export type CompactGeoEntry =
  | readonly [count: number]
  | readonly [count: number, genera: Record<string, number>]
  | readonly [
      count: number,
      genera: Record<string, number>,
      hosts: Record<string, number>,
    ];

export interface CompactGeoDistribution {
  countries: Record<string, CompactGeoEntry>;
  states: Record<string, CompactGeoEntry>;
  counties: Record<string, CompactGeoEntry>;
  countyError?: string;
}

export function topBreakdownEntries(
  record: Record<string, number> | undefined,
  limit = geoTooltipBreakdownLimit,
): Record<string, number> {
  if (!record) return {};
  const entries = Object.entries(record)
    .filter(([, value]) => value > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit);
  return Object.fromEntries(entries);
}

export function encodeGeoMap(
  counts: Record<string, number>,
  meta: Partial<Record<string, OrganismGeoLocationMeta>>,
  filterKey?: (key: string) => boolean,
): Record<string, CompactGeoEntry> {
  const encoded: Record<string, CompactGeoEntry> = {};
  for (const [key, count] of Object.entries(counts)) {
    if (filterKey && !filterKey(key)) continue;
    const entryMeta = meta[key];
    const genera = topBreakdownEntries(entryMeta?.genera);
    const hosts = topBreakdownEntries(entryMeta?.hosts);
    const hasGenera = Object.keys(genera).length > 0;
    const hasHosts = Object.keys(hosts).length > 0;
    if (hasHosts) {
      encoded[key] = [count, genera, hosts];
    } else if (hasGenera) {
      encoded[key] = [count, genera];
    } else {
      encoded[key] = [count];
    }
  }
  return encoded;
}

export function isUsCountyKey(key: string): boolean {
  const separator = key.indexOf("|");
  if (separator <= 0) return false;
  return usStateTopologyNames.has(key.slice(0, separator));
}

/**
 * Serializes `OrganismGeoDistribution` into a compact wire payload for RSC and
 * API responses: deduplicates counts, caps tooltip breakdowns to top 3, omits
 * empty breakdown objects, and (by default) drops non-US `state_province` keys
 * that the US choropleth cannot render.
 */
export function compactGeoDistribution(
  data: OrganismGeoDistribution,
  options: { filterToUsStates?: boolean } = {},
): CompactGeoDistribution {
  const { filterToUsStates = true } = options;
  return {
    countries: encodeGeoMap(data.countryData, data.countryMeta),
    states: encodeGeoMap(
      data.stateData,
      data.stateMeta,
      filterToUsStates ? (name) => usStateTopologyNames.has(name) : undefined,
    ),
    counties: encodeGeoMap(
      data.countyData,
      data.countyMeta,
      filterToUsStates ? isUsCountyKey : undefined,
    ),
    ...(data.countyError ? { countyError: data.countyError } : {}),
  };
}

function decodeGeoMap(encoded: Record<string, CompactGeoEntry>): {
  data: Record<string, number>;
  meta: Record<string, OrganismGeoLocationMeta>;
} {
  const data: Record<string, number> = {};
  const meta: Record<string, OrganismGeoLocationMeta> = {};
  for (const [key, entry] of Object.entries(encoded)) {
    const count = entry[0];
    data[key] = count;
    meta[key] = {
      count,
      genera: entry[1] ?? {},
      hosts: entry[2] ?? {},
    };
  }
  return { data, meta };
}

export function isCompactGeoDistribution(
  value: OrganismGeoDistribution | CompactGeoDistribution,
): value is CompactGeoDistribution {
  return "countries" in value;
}

export function expandGeoDistribution(
  input: OrganismGeoDistribution | CompactGeoDistribution,
): OrganismGeoDistribution {
  if (!isCompactGeoDistribution(input)) return input;
  const countries = decodeGeoMap(input.countries);
  const states = decodeGeoMap(input.states);
  const counties = decodeGeoMap(input.counties);
  return {
    countryData: countries.data,
    countryMeta: countries.meta,
    stateData: states.data,
    stateMeta: states.meta,
    countyData: counties.data,
    countyMeta: counties.meta,
    ...(input.countyError ? { countyError: input.countyError } : {}),
  };
}
