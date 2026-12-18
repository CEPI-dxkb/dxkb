import { validateRql } from "@/lib/data-api/rql";
import type { DataResource } from "@/lib/data-api/types";

import {
  parseCollectionState,
  type CollectionState,
  type CollectionStateOptions,
} from "./collection-state";
import type { SearchParamsRecord } from "./rql";

/** Server-side: `validateRql` pulls zod and the resource registry, which `collection-state.ts` keeps out of client bundles. */
export function parseResourceCollectionState(
  resource: DataResource,
  params: SearchParamsRecord,
  options: CollectionStateOptions,
): CollectionState {
  const state = parseCollectionState(params, options);
  if (state.rql) state.rql = validateRql(resource, state.rql);
  return state;
}
