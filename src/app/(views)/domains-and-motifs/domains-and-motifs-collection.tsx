"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { ProteinFeatureResourceCollection } from "@/components/views/protein-feature-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function DomainsAndMotifsCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Domains and Motifs View"
      title="Domains and Motifs"
      tab={{ key: "proteinFeatures", label: "Domains and Motifs", icon: viewIcons.domainsAndMotifs }}
      guideUrl={guideUrls.domainsAndMotifs}
    >
      <ProteinFeatureResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </SingleCollectionView>
  );
}
