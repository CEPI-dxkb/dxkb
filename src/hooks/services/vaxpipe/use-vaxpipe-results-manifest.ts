import { useApiQuery } from "@/lib/api/hooks";
import { fetchVaxpipeResultsManifest } from "@/lib/vaxpipe/client";
import type { ResultsManifest } from "@/lib/vaxpipe/results/types";

export const vaxpipeResultsManifestKey = (id: string) =>
  ["vaxpipe", "results-manifest", id] as const;

const manifestStaleTimeMs = 10 * 60_000;

/**
 * Where a run's result files are, or why they cannot be read (`problems`),
 * read once the run's results are `ready` (`enabled`; see `resultsStage`).
 * Once delivered, a manifest is immutable, so it stays fresh for 10 minutes
 * across tab switches and revisits without re-reading GoWe.
 */
export function useVaxpipeResultsManifest(id: string, enabled: boolean) {
  return useApiQuery<ResultsManifest>({
    queryKey: vaxpipeResultsManifestKey(id),
    queryFn: ({ signal }) => fetchVaxpipeResultsManifest(id, signal),
    enabled,
    staleTime: manifestStaleTimeMs,
    gcTime: manifestStaleTimeMs,
  });
}
