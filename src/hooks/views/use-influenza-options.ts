"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";

import { DataRepository } from "@/lib/data-api/client";
import type { CollectionResult } from "@/lib/data-api/types";
import {
  fluOptionKeys,
  fluOptionRequest,
  fluOptionShown,
  fluOptionSources,
  fluOptionsFromBuckets,
  mapFluOptions,
  type FluOptionKey,
  type FluOptionList,
  type FluOptions,
} from "@/lib/influenza-search/option-lists";
import { fluFieldVisibility } from "@/lib/influenza-search/normalize";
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

/** What a list whose control is hidden reads as: nothing, and nothing pending. */
const notRead: FluOptionList = { options: [], isLoading: false, error: null };

/**
 * A hidden list reads as not read even when the cache holds it, and gets its
 * cached options back when its control returns (the query key does not change).
 */
function withHiddenLists(lists: FluOptions, shown: ReadonlySet<FluOptionKey>): FluOptions {
  return mapFluOptions((key) => (shown.has(key) ? lists[key] : notRead));
}

/** Module level, so TanStack Query recomputes it only when a list's result changes. */
function combineOptionResults(results: OptionResult[]): FluOptions {
  return mapFluOptions((key) => listOf(key, results[fluOptionKeys.indexOf(key)]));
}

/**
 * The facet-driven option lists of the Influenza Search form (continent,
 * season, subtypes, clades, hosts, countries, ...), read from the Data API
 * through the same-origin gateway.
 *
 * Each list is its own query, so one that fails reports its own error and
 * leaves the others as they are. Host reloads when `hostGroup` changes and
 * Country when `geographicGroup` does; State is always scoped to the United
 * States, and no list's scope follows the virus types (they only show or hide
 * lists). A list is read only while the form shows its control
 * (`fluFieldVisibility`): the influenza A subtype and clade lists with their
 * rows, the influenza B subtypes with influenza B, State with the State select
 * (once the United States is a chosen country), Source and Passage with the
 * advanced options, and `gene` and
 * `product` for a protein search; a hidden list reads as empty and not
 * loading. A list loading anew has no options until it arrives (`isLoading`),
 * as in the legacy form, which emptied Host while it reloaded.
 */
export function useInfluenzaOptions(state: FluSearchState): FluOptions {
  const visible = fluFieldVisibility(state);
  const shown = new Set(fluOptionKeys.filter((key) => fluOptionShown(key, state, visible)));
  const lists = useQueries({
    queries: fluOptionKeys.map((key) => {
      const { resource, request } = fluOptionRequest(key, state);
      return {
        queryKey: ["influenza-options", key, request.rql] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          repository.collection(resource, request, signal),
        enabled: shown.has(key),
        staleTime: optionsStaleTime,
      };
    }),
    combine: combineOptionResults,
  });
  return withHiddenLists(lists, shown);
}
