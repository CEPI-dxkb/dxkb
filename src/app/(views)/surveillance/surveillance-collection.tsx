"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { SurveillanceResourceCollection } from "@/components/views/surveillance-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface SurveillanceCollectionProps {
  initialState: CollectionState;
}

export function SurveillanceCollection({
  initialState,
}: SurveillanceCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Surveillance View"
      title="Surveillance"
      tabs={[
        { key: "surveillance", label: "Surveillance", icon: viewIcons.surveillance },
      ]}
      activeTab="surveillance"
      defaultTab="surveillance"
      guideUrl={guideUrls.surveillance}
      layout="fill"
    >
      <SurveillanceResourceCollection
        initialState={initialState}
        keywordMode="refine"
        serverKeywordMode="exact"
      />
    </EntityViewShell>
  );
}
