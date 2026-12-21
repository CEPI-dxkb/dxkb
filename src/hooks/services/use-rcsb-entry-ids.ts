"use client";

import { useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { apiGet } from "@/lib/api/client";
import type { PdbSource } from "@/lib/forms/pdb-structure-source";
import { isPdbId } from "@/lib/protein-structure-view/mode";
import {
  isEntryIdPrefix,
  rcsbEntryIdsRoute,
  type EntryIdPageResponse,
  type EntryIdVerdict,
} from "@/lib/rcsb/entry-ids";
import { formatPrefixedErrorMessage, noop } from "@/lib/utils";

const entryIdStaleMs = 60 * 60 * 1000;
const verdictKeyRoot = ["rcsb", "entryIds", "verdict"] as const;

function pageKey(prefix: string, page: number) {
  return ["rcsb", "entryIds", "page", prefix, page] as const;
}

function fetchEntryIdPage(
  prefix: string,
  page: number,
  signal: AbortSignal,
  retry: boolean,
): Promise<EntryIdPageResponse> {
  return apiGet<EntryIdPageResponse>(
    rcsbEntryIdsRoute,
    { prefix, page, retry: retry ? 1 : undefined },
    { signal },
  );
}

/** One page of RCSB's entry IDs starting with `prefix` (already normalized), from the server's copy of the list. */
export function useRcsbEntryIdPage(prefix: string, page: number) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: pageKey(prefix, page),
    queryFn: ({ signal }) => fetchEntryIdPage(prefix, page, signal, false),
    enabled: isEntryIdPrefix(prefix),
    placeholderData: keepPreviousData,
    staleTime: entryIdStaleMs,
    retry: false,
  });
  // The last failure stays up until a page arrives or the prefix cannot be asked, so typing on does not flicker the alert.
  const [heldError, setHeldError] = useState<unknown>(null);
  if (query.error !== null) {
    if (query.error !== heldError) setHeldError(query.error);
  } else if (
    heldError !== null &&
    (!isEntryIdPrefix(prefix) ||
      (query.data !== undefined && !query.isPlaceholderData))
  ) {
    setHeldError(null);
  }
  const failure = useRetryKeepingError(
    {
      error: query.error ?? heldError,
      isFetching: query.isFetching,
      // `retry=1` makes the route forget its cached failure; failed verdicts then ask again.
      // A read of this key already in flight would be joined and send no `retry=1`, so this one silently replaces it.
      refetch: () => {
        const queryKey = pageKey(prefix, page);
        void queryClient.cancelQueries(
          { queryKey, exact: true },
          { revert: false, silent: true },
        );
        return queryClient
          .query({
            queryKey,
            queryFn: ({ signal }) =>
              fetchEntryIdPage(prefix, page, signal, true),
            staleTime: 0,
            retry: false,
          })
          .then(
            () => queryClient.invalidateQueries({ queryKey: verdictKeyRoot }),
            noop,
          );
      },
    },
    `${prefix}:${String(page)}`,
  );

  return {
    page: query.data,
    error:
      failure.error === null
        ? null
        : formatPrefixedErrorMessage("RCSB entry list unavailable", failure.error),
    retrying: failure.retrying,
    retry: failure.retry,
  };
}

/**
 * Whether a well-formed PDB ID is missing from RCSB's list, which the backend cannot fetch.
 * A check that is pending or failed decides nothing, so the format check alone applies.
 */
export function usePdbIdUnknown(pdbSource: PdbSource, pdbId: string): boolean {
  const id = pdbId.trim().toUpperCase();
  const checked = pdbSource === "pdb_id" && isPdbId(id);
  const verdict = useQuery({
    queryKey: [...verdictKeyRoot, id],
    queryFn: ({ signal }) =>
      apiGet<EntryIdVerdict>(rcsbEntryIdsRoute, { id }, { signal }),
    enabled: checked,
    staleTime: entryIdStaleMs,
    retry: false,
  });
  return checked && verdict.data?.exists === false;
}
