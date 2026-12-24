"use client";

import { useQuery } from "@tanstack/react-query";

import { preloadArchaeopteryx } from "@/lib/phylogeny/archaeopteryx";
import {
  fetchBacterialTreeXml,
  fetchNextstrainInventory,
  fetchTreeXml,
  fetchViralFamilyBlock,
} from "@/lib/services/organisms/phylogeny";

export function useBacterialTreeXml(taxonId: number) {
  return useQuery({
    queryKey: ["phylogeny", "bacterial", taxonId],
    queryFn: () =>
      fetchBacterialTreeXml(taxonId, { onTreeFound: preloadArchaeopteryx }),
    staleTime: 60 * 60 * 1000,
  });
}

export function useViralFamily(taxonId: number) {
  return useQuery({
    queryKey: ["phylogeny", "viral-family", taxonId],
    queryFn: () => fetchViralFamilyBlock(taxonId),
    staleTime: 60 * 60 * 1000,
  });
}

export function useNextstrainInventory(datasetIds: string[]) {
  return useQuery({
    queryKey: ["phylogeny", "nextstrain-inventory", datasetIds],
    queryFn: () => fetchNextstrainInventory(datasetIds),
    enabled: datasetIds.length > 0,
    initialData: datasetIds.length === 0 ? new Set<string>() : undefined,
    staleTime: 60 * 60 * 1000,
  });
}

export function useViralTreeXml(url: string | null) {
  return useQuery({
    queryKey: ["phylogeny", "viral-tree", url],
    queryFn: () => {
      if (!url) throw new Error("tree URL is required");
      return fetchTreeXml(url);
    },
    enabled: !!url,
    staleTime: 60 * 60 * 1000,
  });
}
