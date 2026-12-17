"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { SerologyResourceCollection } from "@/components/views/serology-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function SerologyCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Serology View"
      title="Serology"
      tab={{ key: "serology", label: "Serology", icon: viewIcons.serology }}
      guideUrl={guideUrls.serology}
    >
      <SerologyResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </SingleCollectionView>
  );
}
