"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { EpitopeResourceCollection } from "@/components/views/epitope-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface EpitopeCollectionProps {
  initialState: CollectionState;
}

export function EpitopeCollection({ initialState }: EpitopeCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Epitope View"
      title="Epitopes"
      tabs={[{ key: "epitopes", label: "Epitopes", icon: viewIcons.epitopes }]}
      activeTab="epitopes"
      defaultTab="epitopes"
      guideUrl={guideUrls.epitopes}
      layout="fill"
    >
      <EpitopeResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </EntityViewShell>
  );
}
