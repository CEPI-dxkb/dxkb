import { booleanFilterValues } from "@/lib/data-api";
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
import { strainMetadata } from "./fields";

export const strainSorts = strainMetadata.sorts;

export const strainCollectionOptions: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", ...strainSorts],
  friendlyFilters: ["taxon_id", "strain", ...strainMetadata.facetFields],
  filterValues: booleanFilterValues(strainMetadata.facetFields),
};

export function parseStrainCollectionState(
  params: SearchParamsRecord,
): CollectionState {
  return parseResourceCollectionState(
    "strain",
    params,
    strainCollectionOptions,
  );
}

export function strainStructuralRql(
  state: CollectionState,
): string | undefined {
  return structuralFilterRql("strain", state, {
    fieldMap: taxonLineageFieldMap,
  });
}
