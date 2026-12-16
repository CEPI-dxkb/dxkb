import "server-only";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { isUpstreamDown } from "@/lib/api/upstream-outage";
import { createSharedCache } from "@/lib/shared-cache";

import { genomeScopeRql } from "./genome-scope";
import type { OrganismFetchOptions } from "./types";
import {
  fetchOrganismSolrJson,
  getBvBrcWebsiteApiBaseUrl,
  isOrganismDataOutage,
  organismJoinFetchTimeoutMs,
  type OrganismRequest,
} from "./utils";

const structureCountRequest: OrganismRequest = {
  source: "protein_structure count",
  label: "PDB structures",
};

/**
 * A taxon's experimental structures as the Protein Structures tab lists them: non-predicted
 * `protein_structure` rows joined to a non-Deprecated lineage genome, because the structure's own
 * `taxon_lineage_ids` is empty or stale. `summary_by_taxon`'s `PDB` also counts AlphaFold models
 * (`Predicted`, ~99.7%); the join takes ~23 s for Bacteria, so use the shared cache.
 */
export function experimentalStructureRql(taxonId: number): string {
  return `and(ne(method,Predicted),eq(genome_id,*),genome(${genomeScopeRql(taxonId)}))`;
}

export async function fetchExperimentalStructureCount(
  taxonId: number,
  options: OrganismFetchOptions = {},
): Promise<number> {
  const baseUrl = getBvBrcWebsiteApiBaseUrl();
  const payload = await fetchOrganismSolrJson(
    `${baseUrl}/protein_structure/?${experimentalStructureRql(taxonId)}&limit(1)&select(pdb_id)`,
    structureCountRequest,
    options.signal,
    undefined,
    organismJoinFetchTimeoutMs,
  );
  const response = payload.response as { numFound?: unknown } | undefined;
  const numFound = response?.numFound;
  if (typeof numFound !== "number" || !Number.isFinite(numFound)) {
    throw new Error("Unexpected SOLR response shape — missing response.numFound");
  }
  return numFound;
}

/** Logs an outage once per failed load; a cached failure is served unlogged. */
async function loadExperimentalStructureCount(taxonId: number): Promise<number> {
  try {
    return await fetchExperimentalStructureCount(taxonId);
  } catch (error) {
    if (isOrganismDataOutage(error)) {
      console.error(`protein-structure-count/${String(taxonId)}: count failed`, error);
    }
    throw error;
  }
}

// One join a day suffices; with Next's data cache (86400 s) underneath, the tile can lag the tab
// by about two days. An outage (even a spent 60 s budget) is cached for the retry window so
// visitors do not each wait for the join; other failures are not.
const experimentalStructureCountCache = createSharedCache<number, number>({
  name: "organism-experimental-structure-count",
  load: (taxonId) => loadExperimentalStructureCount(taxonId),
  freshMs: 24 * 60 * 60 * 1000,
  retryMs: 60_000,
  maxEntries: 2000,
  cacheError: isOrganismDataOutage,
  // Two cold timeouts within 60 s open the breaker for 30 s for every uncached taxon, since All
  // Organisms starts two root joins at once; cached values keep serving. Only the PDB tiles are
  // affected (the summary settles this count on its own), so timeouts stay in `trips`.
  breaker: {
    trips: (error, elapsedMs) =>
      isUpstreamDown(error, upstreamServices.dataApi, {
        elapsedMs,
        budgetMs: organismJoinFetchTimeoutMs,
      }),
  },
});

/**
 * `fetchExperimentalStructureCount` through the process-wide cache, sent
 * without a token or a request signal. A cached failure is the same error
 * object for every visitor, so callers must not mutate it.
 */
export function getSharedExperimentalStructureCount(taxonId: number): Promise<number> {
  return experimentalStructureCountCache.get(taxonId);
}

/**
 * Drops a taxon's cached failed count so the next read joins it again, for a
 * user's retry of the PDB tile (at most once per 10 s per taxon; a cached
 * count and an open breaker are left alone). Returns whether it forgot one.
 */
export function forgetFailedExperimentalStructureCount(taxonId: number): boolean {
  return experimentalStructureCountCache.forgetFailure(taxonId);
}
