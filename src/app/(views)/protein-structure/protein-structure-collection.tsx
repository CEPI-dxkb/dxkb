"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { ProteinStructureResourceCollection } from "@/components/views/protein-structure-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface ProteinStructureCollectionProps {
  initialState: CollectionState;
}

export function ProteinStructureCollection({
  initialState,
}: ProteinStructureCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Protein Structure View"
      title="Protein Structures"
      tabs={[
        { key: "structures", label: "Protein Structures", icon: viewIcons.proteinStructures },
      ]}
      activeTab="structures"
      defaultTab="structures"
      guideUrl={guideUrls.proteinStructures}
      layout="fill"
    >
      <ProteinStructureResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </EntityViewShell>
  );
}
