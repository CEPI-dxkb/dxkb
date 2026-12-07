"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { SerologyResourceCollection } from "@/components/views/serology-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface SerologyCollectionProps {
  initialState: CollectionState;
}

export function SerologyCollection({ initialState }: SerologyCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Serology View"
      title="Serology"
      tabs={[{ key: "serology", label: "Serology", icon: viewIcons.serology }]}
      activeTab="serology"
      defaultTab="serology"
      guideUrl={guideUrls.serology}
      layout="fill"
    >
      <SerologyResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </EntityViewShell>
  );
}
