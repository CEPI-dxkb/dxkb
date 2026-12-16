"use client";

import {
  ResourceFilterBar,
  type ResourceFilterBarProps,
} from "@/components/views/resource-filter-bar";
import { noop } from "@/lib/utils";
import {
  interactionCollectionProfile,
  interactionFacets,
} from "@/lib/views/child-resources";

export type GraphFilterBarProps = Omit<
  ResourceFilterBarProps,
  | "layoutKey"
  | "definitions"
  | "keywordPlaceholder"
  | "columns"
  | "setColumns"
  | "resetColumns"
  | "flushKeywordOnUnmount"
>;

const noColumns: ResourceFilterBarProps["columns"] = [];

/**
 * The Table's facets and layout key, so a favorite facet is shared. The Graph unmounts on a switch to the Table tab,
 * so a keyword still in its debounce is committed then rather than lost.
 */
export function GraphFilterBar(props: GraphFilterBarProps) {
  return (
    <ResourceFilterBar
      {...props}
      layoutKey="collection:ppi"
      definitions={interactionFacets}
      filterLabels={interactionCollectionProfile.filterLabels}
      keywordPlaceholder="Search interaction results..."
      flushKeywordOnUnmount
      columns={noColumns}
      setColumns={noop}
      resetColumns={noop}
    />
  );
}
