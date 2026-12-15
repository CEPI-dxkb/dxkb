import type { OrganismFetchOptions, OrganismGenusFacet } from "./types";
import {
  fetchCachedGenomeFacet,
  getBvBrcWebsiteApiBaseUrl,
  sharedMetadataFacetFetchLimit,
} from "./utils";

export async function fetchOrganismGenera(
  taxonId: number,
  limit = 24,
  options: OrganismFetchOptions = {},
): Promise<OrganismGenusFacet[]> {
  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  // Fetch with at least `sharedMetadataFacetFetchLimit` so this shares the exact
  // React.cache() key with `fetchOrganismMetadataFacets`'s `genus` facet on overview pages.
  const fetchLimit = Math.max(limit, sharedMetadataFacetFetchLimit);
  const buckets = await fetchCachedGenomeFacet(
    baseUrl,
    taxonId,
    "genus",
    fetchLimit,
    options.signal,
  );
  return limit > 0 ? buckets.slice(0, limit) : buckets;
}
