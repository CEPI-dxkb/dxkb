"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchRcsbEntryIds } from "@/lib/rcsb/entry-ids";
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
