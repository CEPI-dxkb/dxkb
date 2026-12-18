import type {
  CollectionState,
  CollectionStateOptions,
} from "@/lib/views/collection-state";
import { parseResourceCollectionState } from "@/lib/views/parse-resource-collection-state";
import type { SearchParamsRecord } from "@/lib/views/rql";
import { structuralFilterRql } from "@/lib/views/structural-rql";
import { taxonomyMetadata } from "./fields";

export const taxonomySorts = taxonomyMetadata.sorts;

export const taxonomyCollectionOptions: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", ...taxonomySorts],
  // `taxon_id` is not remapped downstream: it is already taxonomy's own id field (see `taxonLineageFieldMap`).
  friendlyFilters: ["taxon_id", ...taxonomyMetadata.facetFields],
};

export function parseTaxonomyCollectionState(
  params: SearchParamsRecord,
): CollectionState {
  return parseResourceCollectionState(
    "taxonomy",
    params,
    taxonomyCollectionOptions,
  );
}

export function taxonomyStructuralRql(
  state: CollectionState,
): string | undefined {
  return structuralFilterRql("taxonomy", state);
}
