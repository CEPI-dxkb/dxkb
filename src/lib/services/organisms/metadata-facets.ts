import { foldFacetBuckets } from "./fold-facet-buckets";
import type { GenomeScope } from "./genome-scope";
import { metadataFieldLabel } from "./metadata-field-labels";
import type { OrganismFetchOptions, OrganismMetadataFacets } from "./types";
import {
  fetchCachedGenomeFacet,
  getBvBrcWebsiteApiBaseUrl,
  sharedCountryFacetFetchLimit,
  sharedMetadataFacetFetchLimit,
  withOrganismRequestLabel,
} from "./utils";

async function fetchMetadataFacet(
  baseUrl: string,
  scope: GenomeScope,
  field: string,
  keep: number | undefined,
  signal: AbortSignal | undefined,
) {
  // Match GeoDistribution's limit on `isolation_country` so both widgets share
  // one React.cache() entry per server render; other bounded fields over-fetch
  // 200 raw buckets before folding so case/variant buckets merge cleanly.
  const baseLimit =
    field === "isolation_country"
      ? sharedCountryFacetFetchLimit
      : sharedMetadataFacetFetchLimit;
  const fetchLimit = keep === undefined ? undefined : Math.max(keep, baseLimit);
  try {
    const buckets = await fetchCachedGenomeFacet(
      baseUrl,
      scope,
      field,
      fetchLimit,
      signal,
    );
    return keep === undefined ? buckets : foldFacetBuckets(buckets).slice(0, keep);
  } catch (error) {
    throw withOrganismRequestLabel(error, metadataFieldLabel(field));
  }
}

export async function fetchOrganismMetadataFacets(
  scope: GenomeScope,
  fields: string[],
  options: OrganismFetchOptions & { limit?: number } = {},
): Promise<OrganismMetadataFacets> {
  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  const defaultLimit =
    options.limit !== undefined && options.limit > 0 ? options.limit : 12;
  const settled = await Promise.allSettled(
    fields.map((field) =>
      fetchMetadataFacet(
        baseUrl,
        scope,
        field,
        field === "collection_year" ? undefined : defaultLimit,
        options.signal,
      ),
    ),
  );

  const failed = settled.find((result) => result.status === "rejected");
  if (failed?.status === "rejected") {
    throw failed.reason;
  }

  return fields.reduce<OrganismMetadataFacets>((facets, field, index) => {
    const result = settled[index];
    if (result.status === "fulfilled") {
      facets[field] = result.value;
    }
    return facets;
  }, {});
}
