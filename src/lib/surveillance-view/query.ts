import type {
  CollectionState,
  CollectionStateOptions,
} from "@/lib/views/collection-state";
import { parseResourceCollectionState } from "@/lib/views/parse-resource-collection-state";
import type { SearchParamsRecord } from "@/lib/views/rql";
import { structuralFilterRql } from "@/lib/views/structural-rql";
import { surveillanceMetadata } from "./fields";

export const surveillanceSorts = surveillanceMetadata.sorts;

export const surveillanceCollectionOptions: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", ...surveillanceSorts],
  friendlyFilters: surveillanceMetadata.facetFields,
};

export function parseSurveillanceCollectionState(
  params: SearchParamsRecord,
): CollectionState {
  return parseResourceCollectionState(
    "surveillance",
    params,
    surveillanceCollectionOptions,
  );
}

export function surveillanceStructuralRql(
  state: CollectionState,
): string | undefined {
  return structuralFilterRql("surveillance", state);
}
