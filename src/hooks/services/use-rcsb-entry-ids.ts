"use client";

import { useQuery } from "@tanstack/react-query";
import type { PdbSource } from "@/lib/forms/pdb-structure-source";
import { entryIdSet, fetchRcsbEntryIds } from "@/lib/rcsb/entry-ids";
import { formatPrefixedErrorMessage } from "@/lib/utils";

/** The current RCSB entry IDs, read once per session (the list changes weekly). */
export function useRcsbEntryIds() {
  const query = useQuery({
    queryKey: ["rcsb", "entryIds"],
    queryFn: ({ signal }) => fetchRcsbEntryIds(signal),
    staleTime: Infinity,
    retry: false,
  });

  return {
    ids: query.data,
    isLoading: query.isPending,
    error: query.error
      ? formatPrefixedErrorMessage("RCSB entry list unavailable", query.error)
      : null,
    retry: () => {
      void query.refetch();
    },
  };
}

/**
 * Whether a 4-character PDB ID is missing from RCSB's list, which the backend cannot fetch. A list
 * that did not load decides nothing, so the format check alone applies.
 */
export function usePdbIdUnknown(pdbSource: PdbSource, pdbId: string): boolean {
  const { ids } = useRcsbEntryIds();
  const id = pdbId.trim();
  return (
    pdbSource === "pdb_id" &&
    ids !== undefined &&
    id.length === 4 &&
    !entryIdSet(ids).has(id.toUpperCase())
  );
}
