"use client";

import { useQuery } from "@tanstack/react-query";
import { DataRepository, eq } from "@/lib/data-api";
import { partitionNarrowingTaxa } from "@/lib/taxon-view/narrowing-taxa";

const repository = new DataRepository();
const narrowingTaxaCount = 12;
const narrowingTaxaStaleMs = 10 * 60_000;

export function useNarrowingTaxa(taxonId: string | undefined, limit: number) {
  return useQuery({
    queryKey: ["narrowing-taxa", taxonId, limit],
    enabled: taxonId !== undefined,
    staleTime: narrowingTaxaStaleMs,
    queryFn: async ({ signal }) => {
      const result = await repository.collection(
        "taxonomy",
        {
          rql: eq("taxonomy", "parent_id", taxonId ?? ""),
          sort: { field: "genomes", direction: "desc" },
          fields: ["taxon_id", "taxon_name", "genomes"],
          pageSize: narrowingTaxaCount,
        },
        signal,
      );
      return partitionNarrowingTaxa(result.rows, limit);
    },
  });
}
