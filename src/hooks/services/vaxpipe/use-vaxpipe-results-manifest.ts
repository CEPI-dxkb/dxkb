import { useApiQuery } from "@/lib/api/hooks";
import { fetchVaxpipeResultsManifest } from "@/lib/vaxpipe/client";
import type { ResultsManifest } from "@/lib/vaxpipe/results/types";

export const vaxpipeResultsManifestKey = (id: string) =>
  ["vaxpipe", "results-manifest", id] as const;

/**
 * Where a run's result files are, or why they cannot be read (`problems`),
 * read once the run's results are `ready` (`enabled`; see `resultsStage`).
 * Kept for a minute, so a tab switch does not read GoWe's submission again.
 */
export function useVaxpipeResultsManifest(id: string, enabled: boolean) {
  return useApiQuery<ResultsManifest>({
    queryKey: vaxpipeResultsManifestKey(id),
    queryFn: ({ signal }) => fetchVaxpipeResultsManifest(id, signal),
    enabled,
    staleTime: 60_000,
  });
}
