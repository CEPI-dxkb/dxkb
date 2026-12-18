"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { SurveillanceResourceCollection } from "@/components/views/surveillance-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function SurveillanceCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Surveillance View"
      title="Surveillance"
      tab={{ key: "surveillance", label: "Surveillance", icon: viewIcons.surveillance }}
      guideUrl={guideUrls.surveillance}
    >
      <SurveillanceResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </SingleCollectionView>
  );
}
