"use client";

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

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

  return {
    page: query.data,
    error: query.error
      ? formatPrefixedErrorMessage("RCSB entry list unavailable", query.error)
      : null,
    retrying: query.isError && query.isFetching,
    retry: () => {
      // `retry=1` makes the route forget its cached failure; failed verdicts then ask again.
      void queryClient
        .query({
          queryKey: pageKey(prefix, page),
          queryFn: ({ signal }) => fetchEntryIdPage(prefix, page, signal, true),
          staleTime: 0,
          retry: false,
        })
        .then(
          () => queryClient.invalidateQueries({ queryKey: verdictKeyRoot }),
          noop,
        );
    },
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
