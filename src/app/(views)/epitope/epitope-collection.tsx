"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { EpitopeResourceCollection } from "@/components/views/epitope-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function EpitopeCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Epitope View"
      title="Epitopes"
      tab={{ key: "epitopes", label: "Epitopes", icon: viewIcons.epitopes }}
      guideUrl={guideUrls.epitopes}
    >
      <EpitopeResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </SingleCollectionView>
  );
}
