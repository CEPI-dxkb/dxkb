"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { TaxonomyResourceCollection } from "@/components/views/taxonomy-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function TaxonomyCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Taxonomy View"
      title="Taxa"
      tab={{ key: "taxons", label: "Taxa", icon: viewIcons.taxonomy }}
      guideUrl={guideUrls.taxonomy}
    >
      <TaxonomyResourceCollection initialState={initialState} />
    </SingleCollectionView>
  );
}
