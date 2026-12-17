"use client";

import { SingleCollectionView } from "@/components/views/single-collection-view";
import { viewIcons } from "@/components/views/view-icons";
import { ProteinStructureResourceCollection } from "@/components/views/protein-structure-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

export function ProteinStructureCollection({ initialState }: { initialState: CollectionState }) {
  return (
    <SingleCollectionView
      viewLabel="Protein Structure View"
      title="Protein Structures"
      tab={{ key: "structures", label: "Protein Structures", icon: viewIcons.proteinStructures }}
      guideUrl={guideUrls.proteinStructures}
    >
      <ProteinStructureResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </SingleCollectionView>
  );
}
