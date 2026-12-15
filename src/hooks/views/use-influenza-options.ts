"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";

import { DataRepository } from "@/lib/data-api/client";
import type { CollectionResult } from "@/lib/data-api/types";
import {
  fluOptionEnabled,
  fluOptionKeys,
  fluOptionRequest,
  fluOptionSources,
  fluOptionsFromBuckets,
  type FluOptionKey,
  type FluOptionList,
  type FluOptions,
} from "@/lib/influenza-search/option-lists";
import type { FluSearchState } from "@/lib/influenza-search/types";
import { formatUserFacingErrorMessage } from "@/lib/utils";

const repository = new DataRepository();

/** The lists change when data is loaded, not while someone fills in the form. */
const optionsStaleTime = 60 * 60 * 1000;

/** For an error that carries no message of its own. */
const unreadableListMessage = "This list could not be loaded.";

type OptionResult = UseQueryResult<CollectionResult<Record<string, unknown>>>;

function listOf(key: FluOptionKey, result: OptionResult | undefined): FluOptionList {
  if (!result) return { options: [], isLoading: false, error: null };
  return {
    options: fluOptionsFromBuckets(key, result.data?.facets[fluOptionSources[key].field]),
    isLoading: result.isLoading,
    error: result.error ? formatUserFacingErrorMessage(result.error, unreadableListMessage) : null,
  };
}

/** Module level, so TanStack Query recomputes it only when a list's result changes. */
function combineOptionResults(results: OptionResult[]): FluOptions {
  return Object.fromEntries(
    fluOptionKeys.map((key, index) => [key, listOf(key, results[index])]),
  ) as FluOptions;
}

/**
 * The facet-driven option lists of the Influenza Search form (continent,
 * season, subtypes, clades, hosts, countries, ...), read from the Data API
 * through the same-origin gateway.
 *
 * Each list is its own query, so one that fails reports its own error and
 * leaves the others as they are. Host reloads when `hostGroup` changes and
 * Country when `geographicGroup` does; no list follows the virus types, so
 * toggling one sends nothing. `gene` and `product` are read only for a
 * protein search. A list loading anew has no options until it arrives
 * (`isLoading`), as in the legacy form, which emptied Host while it reloaded.
 */
export function useInfluenzaOptions(state: FluSearchState): FluOptions {
  return useQueries({
    queries: fluOptionKeys.map((key) => {
      const { resource, request } = fluOptionRequest(key, state);
      return {
        queryKey: ["influenza-options", key, request.rql] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          repository.collection(resource, request, signal),
        enabled: fluOptionEnabled(key, state),
        staleTime: optionsStaleTime,
      };
    }),
    combine: combineOptionResults,
  });
}
