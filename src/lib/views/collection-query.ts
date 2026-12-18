import { validateRql } from "@/lib/data-api/rql";
import type { DataResource } from "@/lib/data-api/types";

import {
  parseCollectionState,
  type CollectionState,
  type CollectionStateOptions,
} from "./collection-state";
import type { DerivedFieldMetadata } from "./field-metadata";
import type { SearchParamsRecord } from "./rql";
import {
  structuralFilterRql,
  type StructuralFilterOptions,
} from "./structural-rql";

interface CollectionQueryOptions {
  friendlyFilterPrefix?: readonly string[];
  filterValues?: CollectionStateOptions["filterValues"];
  legacyRqlFilter?: boolean;
  fieldMap?: StructuralFilterOptions["fieldMap"];
}

interface CollectionQuery {
  options: CollectionStateOptions;
  parse: (params: SearchParamsRecord) => CollectionState;
  structuralRql: (state: CollectionState) => string | undefined;
}

/** Kept out of `collection-state.ts`: `validateRql` pulls zod and the resource registry, which the client importers of that file must not load. */
export function collectionQuery(
  resource: DataResource,
  metadata: Pick<DerivedFieldMetadata, "sorts" | "facetFields">,
  {
    friendlyFilterPrefix = [],
    filterValues,
    legacyRqlFilter,
    fieldMap,
  }: CollectionQueryOptions = {},
): CollectionQuery {
  const options: CollectionStateOptions = {
    defaultSort: "unsorted",
    sortAllowlist: ["unsorted", ...metadata.sorts],
    friendlyFilters: [
      ...new Set([...friendlyFilterPrefix, ...metadata.facetFields]),
    ],
    ...(filterValues && { filterValues }),
    ...(legacyRqlFilter && { legacyRqlFilter }),
  };
  return {
    options,
    parse: (params) => {
      const state = parseCollectionState(params, options);
      if (state.rql) state.rql = validateRql(resource, state.rql);
      return state;
    },
    structuralRql: (state) => structuralFilterRql(resource, state, { fieldMap }),
  };
}
