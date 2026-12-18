import type {
  CollectionState,
  CollectionStateOptions,
} from "@/lib/views/collection-state";
import { parseResourceCollectionState } from "@/lib/views/parse-resource-collection-state";
import type { SearchParamsRecord } from "@/lib/views/rql";
import { structuralFilterRql } from "@/lib/views/structural-rql";
import { serologyMetadata } from "./fields";

export const serologySorts = serologyMetadata.sorts;

export const serologyCollectionOptions: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", ...serologySorts],
  friendlyFilters: serologyMetadata.facetFields,
};

export function parseSerologyCollectionState(
  params: SearchParamsRecord,
): CollectionState {
  return parseResourceCollectionState(
    "serology",
    params,
    serologyCollectionOptions,
  );
}

export function serologyStructuralRql(
  state: CollectionState,
): string | undefined {
  return structuralFilterRql("serology", state);
}
