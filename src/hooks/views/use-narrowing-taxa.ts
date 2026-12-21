"use client";

import { useQuery } from "@tanstack/react-query";
import { DataRepository, eq } from "@/lib/data-api";
import { serializeInClause } from "@/lib/data-api/rql";
import { popularTaxa } from "@/lib/taxon-view/popular-taxa";
import { suggestNarrowingTaxa } from "@/lib/taxon-view/narrowing-taxa";

const repository = new DataRepository();
const narrowingTaxaCount = 12;
const narrowingTaxaStaleMs = 10 * 60_000;
const taxonFields = ["taxon_id", "taxon_name", "genomes"];

function pageMayHideEligible(
  rows: readonly Record<string, unknown>[],
  limit: number,
): boolean {
  return (
    rows.length >= narrowingTaxaCount &&
    rows.some((row) => !(Number(row.genomes) <= limit))
  );
}

function popularWithin(taxonId: string): string {
  const ids = popularTaxa.map((taxon) => taxon.taxonId);
  return `and(${serializeInClause("taxonomy", "taxon_id", ids)},${eq("taxonomy", "lineage_ids", taxonId)})`;
}

export function useNarrowingTaxa(taxonId: string | undefined, limit: number) {
  return useQuery({
    queryKey: ["narrowing-taxa", taxonId, limit],
    enabled: taxonId !== undefined,
    staleTime: narrowingTaxaStaleMs,
    queryFn: async ({ signal }) => {
      const scope = taxonId ?? "";
      const [popular, children] = await Promise.all([
        repository
          .collection(
            "taxonomy",
            {
              rql: popularWithin(scope),
              fields: taxonFields,
              pageSize: popularTaxa.length,
            },
            signal,
          )
          .then((result) => result.rows)
          .catch(() => []),
        repository.collection(
          "taxonomy",
          {
            rql: eq("taxonomy", "parent_id", scope),
            sort: { field: "genomes", direction: "desc" },
            fields: taxonFields,
            pageSize: narrowingTaxaCount,
          },
          signal,
        ),
      ]);
      const underLimit = pageMayHideEligible(children.rows, limit)
        ? await repository
            .collection(
              "taxonomy",
              {
                rql: `and(${eq("taxonomy", "parent_id", scope)},le(genomes,${String(limit)}))`,
                sort: { field: "genomes", direction: "desc" },
                fields: taxonFields,
                pageSize: narrowingTaxaCount,
              },
              signal,
            )
            .then((result) => result.rows)
            .catch(() => [])
        : [];
      return suggestNarrowingTaxa(
        popular,
        [...children.rows, ...underLimit],
        limit,
      );
    },
  });
}
