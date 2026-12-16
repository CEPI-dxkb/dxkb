"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";

import { DataRepository } from "@/lib/data-api/client";
import type { CollectionResult } from "@/lib/data-api/types";
import {
  fluOptionKeys,
  fluOptionRequest,
  fluOptionShown,
  fluOptionSources,
  fluOptionsFromBuckets,
  mapFluOptions,
  type FluOption,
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

/** One list's query, as `combineOptionResults` reads it; `listFrom` turns it into the list the form reads. */
interface ListRead {
  options: FluOption[];
  isLoading: boolean;
  isFetching: boolean;
  /** A read waiting for the browser to come back online: not fetching, and still without an answer. */
  isPaused: boolean;
  /** The query's own error, unformatted: its identity tells a retry's answer from the failure it replaces. */
  error: unknown;
  refetch: () => void;
}

/** What a list whose control is hidden reads as: nothing, nothing pending, and nothing to retry. */
const notRead: FluOptionList = {
  options: [],
  isLoading: false,
  error: null,
  retry: () => {
    // Not read, so there is nothing to read again.
  },
  retrying: false,
};

/** A Retry the user pressed: the error it replaces and the scope it was pressed in, so a new scope drops it. */
interface PendingRetry {
  error: unknown;
  rql: string | undefined;
}

type PendingRetries = Partial<Record<FluOptionKey, PendingRetry | undefined>>;

function readOf(key: FluOptionKey, result: OptionResult | undefined): ListRead {
  return {
    options: fluOptionsFromBuckets(key, result?.data?.facets[fluOptionSources[key].field]),
    isLoading: result?.isLoading ?? false,
    isFetching: result?.isFetching ?? false,
    isPaused: result?.isPaused ?? false,
    error: result?.error ?? null,
    refetch: () => {
      void result?.refetch();
    },
  };
}

/**
 * Whether a Retry the user pressed still has no answer. TanStack resets a query that never had data to `pending` when it reads again,
 * so the answer is a read no longer running whose error is gone or new; `isPaused` (offline) counts as running.
 */
function retryRunning(read: ListRead, rql: string | undefined, pending: PendingRetry | undefined) {
  return (
    pending !== undefined &&
    pending.rql === rql &&
    (read.isFetching || read.isPaused || (read.error !== null && read.error === pending.error))
  );
}

/**
 * The list the form reads. While a Retry has no answer the list keeps the error
 * it had and reports `retrying`, instead of turning into a loading list that
 * drops the error and its Retry button (what `useRetryKeepingError` does for
 * the app's other lists).
 */
function listFrom(
  read: ListRead,
  running: PendingRetry | undefined,
  retry: () => void,
): FluOptionList {
  const error = read.error ?? running?.error ?? null;
  return {
    options: read.options,
    isLoading: read.isLoading && running === undefined,
    error: error === null ? null : formatUserFacingErrorMessage(error, unreadableListMessage),
    retry,
    retrying: running !== undefined,
  };
}

/**
 * A hidden list reads as not read even when the cache holds it, and gets its
 * cached options back when its control returns (the query key does not change).
 */
function withHiddenLists(lists: FluOptions, shown: ReadonlySet<FluOptionKey>): FluOptions {
  return mapFluOptions((key) => (shown.has(key) ? lists[key] : notRead));
}

/** Module level, so TanStack Query recomputes it only when a list's result changes. */
function combineOptionResults(results: OptionResult[]): Record<FluOptionKey, ListRead> {
  return mapFluOptions((key) => readOf(key, results[fluOptionKeys.indexOf(key)]));
}

/**
 * The facet-driven option lists of the Influenza Search form, one query per list so a failing list keeps its own error and its `retry` reads that list only.
 * A list is read only while its control shows (`fluFieldVisibility`); a hidden one is empty, not loading (docs/architecture.md → Influenza Search).
 */
export function useInfluenzaOptions(state: FluSearchState): FluOptions {
  const visible = fluFieldVisibility(state);
  const shown = new Set(fluOptionKeys.filter((key) => fluOptionShown(key, state, visible)));
  const requests = mapFluOptions((key) => fluOptionRequest(key, state));
  const [pending, setPending] = useState<PendingRetries>({});
  const reads = useQueries({
    queries: fluOptionKeys.map((key) => {
      const { resource, request } = requests[key];
      return {
        // No `placeholderData`: a re-scoped list shows no options until its own arrive, as the legacy form emptied Host while it reloaded.
        queryKey: ["influenza-options", key, request.rql] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          repository.collection(resource, request, signal),
        enabled: shown.has(key),
        staleTime: optionsStaleTime,
      };
    }),
    combine: combineOptionResults,
  });
  const running = mapFluOptions((key) => {
    const live = pending[key];
    return shown.has(key) && retryRunning(reads[key], requests[key].request.rql, live) ? live : undefined;
  });
  // A Retry that has its answer (or whose list or scope changed) is dropped, as `useRetryKeepingError` does.
  const answered = fluOptionKeys.filter((key) => pending[key] !== undefined && running[key] === undefined);
  if (answered.length > 0)
    setPending(answered.reduce<PendingRetries>((next, key) => ({ ...next, [key]: undefined }), pending));
  const lists = mapFluOptions((key) => {
    const read = reads[key];
    const { rql } = requests[key].request;
    return listFrom(read, running[key], () => {
      setPending((current) => ({ ...current, [key]: { error: read.error, rql } }));
      read.refetch();
    });
  });
  return withHiddenLists(lists, shown);
}
