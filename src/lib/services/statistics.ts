import {
  fetchUpstream,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { getRequiredEnv } from "@/lib/env";
import {
  genomeScopeRql,
  nonDeprecatedGenomeClause,
} from "@/lib/services/organisms/genome-scope";
import { createSharedCache } from "@/lib/shared-cache";
import { formatUserFacingErrorMessage } from "@/lib/utils";

export type StatisticKey =
  | "viralGenomes"
  | "proteinEntries"
  | "virusSpecies"
  | "epitopes"
  | "taxons"
  | "proteinStructures"
  | "proteinFeatures"
  | "genomes";

export interface StatisticDefinition<K extends string = StatisticKey> {
  readonly key: K;
  readonly label: string;
  readonly core: string;
  readonly filter: string;
}

/** NCBI "Viruses": the taxon the Viruses landing tile and Taxonomy header count under. */
const virusesTaxonId = 10239;

export const dbStatisticsDefinitions: readonly StatisticDefinition[] = Object.freeze([
  { key: "viralGenomes", label: "Viral Genomes", core: "genome", filter: genomeScopeRql(virusesTaxonId) },
  { key: "proteinEntries", label: "Protein Entries", core: "genome_feature", filter: "eq(feature_type,CDS)" },
  { key: "virusSpecies", label: "Virus Species", core: "taxonomy", filter: "and(eq(taxon_rank,species),eq(lineage,*Viruses*))" },
  { key: "epitopes", label: "Epitopes", core: "epitope", filter: "" },
  { key: "taxons", label: "Taxons", core: "taxonomy", filter: "" },
  // protein_structure is ~99.7% AlphaFold models; only experimental entries are PDB structures.
  { key: "proteinStructures", label: "PDB Structures", core: "protein_structure", filter: "ne(method,Predicted)" },
  { key: "proteinFeatures", label: "Protein Features", core: "protein_feature", filter: "" },
  { key: "genomes", label: "Genomes", core: "genome", filter: nonDeprecatedGenomeClause },
] as const);

export type StatisticCounts<K extends string = StatisticKey> = Record<K, number | null>;

export interface DbStatistics<K extends string = StatisticKey> {
  counts: StatisticCounts<K>;
  /**
   * Why no count loaded: the first failure, condensed; `null` while any count
   * loaded.
   */
  unavailableReason: string | null;
}

interface FetchOptions {
  signal?: AbortSignal;
}

interface SolrCountResponse {
  response?: { numFound?: unknown };
}

const oneHourSeconds = 3600;

// `e2e-mock`'s `maybeSolrCount` explicitly matches `limit(1)` on `taxonomy` and
// `protein_structure` statistics queries; every other core only needs `numFound`
// via `limit(0)` without downloading a discarded Solr document.
const limitOneCountCores = new Set(["taxonomy", "protein_structure"]);

function buildCountUrl(baseUrl: string, definition: StatisticDefinition<string>): string {
  const trimmedBase = baseUrl.replace(/\/+$/, "");
  const filter = definition.filter ? `${definition.filter}&` : "";
  const limit = limitOneCountCores.has(definition.core) ? "limit(1)" : "limit(0)";
  return `${trimmedBase}/${definition.core}/?${filter}${limit}`;
}

async function fetchCount(
  definition: StatisticDefinition<string>,
  baseUrl: string,
  signal: AbortSignal | undefined,
): Promise<number> {
  const url = buildCountUrl(baseUrl, definition);
  // The shared Data API budget applies; the CDS count over `genome_feature`
  // routinely takes 7–8 s.
  const response = await fetchUpstream(
    url,
    {
      method: "GET",
      headers: { Accept: "application/solr+json" },
      signal,
      next: { revalidate: oneHourSeconds },
    },
    { service: upstreamServices.dataApi, timeoutMs: upstreamTimeoutMs.dataApi },
  );

  if (!response.ok) {
    throw await upstreamResponseError(response, upstreamServices.dataApi);
  }

  const payload = (await response.json()) as SolrCountResponse;
  const numFound = payload.response?.numFound;
  if (typeof numFound !== "number" || !Number.isFinite(numFound)) {
    throw new Error(`Unexpected SOLR response shape — missing response.numFound`);
  }
  return numFound;
}

export async function fetchStatisticCounts<K extends string>(
  definitions: readonly StatisticDefinition<K>[],
  options: FetchOptions = {},
): Promise<DbStatistics<K>> {
  const baseUrl = getRequiredEnv("NEXT_PUBLIC_DATA_API");
  const settled = await Promise.allSettled(
    definitions.map((definition) =>
      fetchCount(definition, baseUrl, options.signal),
    ),
  );

  const counts = {} as StatisticCounts<K>;
  const failures: unknown[] = [];
  settled.forEach((result, index) => {
    const definition = definitions[index];
    if (result.status === "fulfilled") {
      counts[definition.key] = result.value;
      return;
    }
    const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
    console.error(`BV-BRC count failed for ${definition.core}: ${reason}`);
    failures.push(result.reason);
    counts[definition.key] = null;
  });

  return {
    counts,
    unavailableReason:
      failures.length === settled.length
        ? formatUserFacingErrorMessage(failures[0], "")
        : null,
  };
}

interface CachedStatistics<K extends string> {
  statistics: DbStatistics<K>;
  /** The latest fetch loaded every count. */
  complete: boolean;
}

const completeFreshMs = 3_600_000;
const incompleteFreshMs = 60_000;

function mergeStatistics<K extends string>(
  definitions: readonly StatisticDefinition<K>[],
  latest: DbStatistics<K>,
  previous: DbStatistics<K> | undefined,
): CachedStatistics<K> {
  const counts = {} as StatisticCounts<K>;
  for (const { key } of definitions) {
    counts[key] = latest.counts[key] ?? previous?.counts[key] ?? null;
  }
  const known = Object.values(counts).some((count) => count !== null);
  return {
    statistics: {
      counts,
      unavailableReason: known ? null : latest.unavailableReason,
    },
    complete: Object.values(latest.counts).every((count) => count !== null),
  };
}

/**
 * One shared stale-while-revalidate cache entry for a list of counts. The
 * loader settles every count, so it throws only for a missing env var, which
 * must not be cached. `name` is unique per list: caches with the same name
 * share state.
 */
export function createStatisticsCache<K extends string>(
  name: string,
  definitions: readonly StatisticDefinition<K>[],
): () => Promise<DbStatistics<K>> {
  const cache = createSharedCache<"all", CachedStatistics<K>>({
    name,
    load: async (_key, previous) =>
      mergeStatistics(
        definitions,
        await fetchStatisticCounts(definitions),
        previous?.statistics,
      ),
    freshMs: (value) => (value.complete ? completeFreshMs : incompleteFreshMs),
    retryMs: incompleteFreshMs,
  });
  return async () => (await cache.get("all")).statistics;
}

export const getDbStatistics = createStatisticsCache(
  "db-statistics",
  dbStatisticsDefinitions,
);
