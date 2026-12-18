import type {
  CollectionState,
  CollectionStateOptions,
} from "@/lib/views/collection-state";
import { parseResourceCollectionState } from "@/lib/views/parse-resource-collection-state";
import type { SearchParamsRecord } from "@/lib/views/rql";
import {
  structuralFilterRql,
  taxonLineageFieldMap,
} from "@/lib/views/structural-rql";
import { proteinStructureMetadata } from "./fields";

export const proteinStructureSorts = proteinStructureMetadata.sorts;

export const proteinStructureCollectionOptions: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", ...proteinStructureSorts],
  friendlyFilters: [
    "taxon_id",
    "genome_id",
    ...proteinStructureMetadata.facetFields,
  ],
};

export function parseProteinStructureCollectionState(
  params: SearchParamsRecord,
): CollectionState {
  return parseResourceCollectionState(
    "protein_structure",
    params,
    proteinStructureCollectionOptions,
  );
}

export function proteinStructureStructuralRql(
  state: CollectionState,
): string | undefined {
  return structuralFilterRql("protein_structure", state, {
    fieldMap: taxonLineageFieldMap,
  });
}
