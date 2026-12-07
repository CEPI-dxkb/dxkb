"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { StrainResourceCollection } from "@/components/views/strain-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface StrainCollectionProps {
  initialState: CollectionState;
}

export function StrainCollection({ initialState }: StrainCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Strain View"
      title="Strains"
      tabs={[{ key: "strain", label: "Strains", icon: viewIcons.strains }]}
      activeTab="strain"
      defaultTab="strain"
      guideUrl={guideUrls.strains}
      layout="fill"
    >
      <StrainResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </EntityViewShell>
  );
}
