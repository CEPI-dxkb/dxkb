import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { DataRepository, retryRateLimited } from "@/lib/data-api/client";
import { maxRqlInValues, serializeInClause } from "@/lib/data-api/rql";
import type { ExportResult } from "@/lib/data-api/types";
import {
  hitDetailFields,
  hitDetailIdChunks,
  hitDetailIdField,
  hitDetailResource,
  indexHitDetails,
  type BlastHitDetail,
} from "@/lib/blast/hit-details";
import type { BlastHit } from "@/lib/blast/types";

const repository = new DataRepository();

type ChunkResult = UseQueryResult<ExportResult<Record<string, unknown>>>;

interface BlastHitDetails {
  details: Map<string, BlastHitDetail>;
  /** True until every chunk has answered (or failed); there is nothing to wait for when no hit names a `fig|` feature. */
  isLoading: boolean;
  /** The first failed chunk's error; the chunks that answered still fill `details`. */
  error: Error | null;
  isFetching: boolean;
  /** Retries the failed chunks only. */
  refetch: () => void;
}

/** Module level, so TanStack Query recomputes it only when a chunk's result changes and `details` keeps its identity between renders. */
function combineChunkResults(results: ChunkResult[]): BlastHitDetails {
  return {
    details: indexHitDetails(results.flatMap((result) => result.data?.rows ?? [])),
    isLoading: results.some((result) => result.isPending),
    error: results.find((result) => result.error !== null)?.error ?? null,
    isFetching: results.some((result) => result.isFetching),
    refetch: () => {
      for (const result of results) {
        if (result.isError) void result.refetch();
      }
    },
  };
}

/**
 * Product, genome and feature id of each hit's subject from the Data API, which a real BLAST output never carries. The
 * key holds the chunk's ids, not its position and first id, or two jobs sharing a first subject share a cached chunk.
 */
export function useBlastHitDetails(hits: BlastHit[]): BlastHitDetails {
  const chunks = hitDetailIdChunks(hits);
  return useQueries({
    queries: chunks.map((ids) => ({
      queryKey: ["blast-hit-details", ids],
      // The chunks go out together against one `genome_feature` rate limit, so each waits out its own 429 (for its
      // Retry-After) rather than spending the query's one retry inside the same closed window.
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        retryRateLimited(
          () =>
            repository.export(
              hitDetailResource,
              {
                rql: serializeInClause(hitDetailResource, hitDetailIdField, ids),
                fields: hitDetailFields,
                limit: maxRqlInValues,
              },
              signal,
            ),
          signal,
        ),
      staleTime: Infinity,
      retry: 1,
    })),
    combine: combineChunkResults,
  });
}
