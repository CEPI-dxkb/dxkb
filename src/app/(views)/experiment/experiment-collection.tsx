"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { ExperimentResourceCollection } from "@/components/views/experiment-resource-collection";
import { ExperimentBiosetCollection } from "@/components/views/experiment-bioset-collection";
import type { ExperimentCollectionTab } from "@/lib/experiment-view";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface ExperimentCollectionProps {
  initialState: CollectionState;
  activeTab: ExperimentCollectionTab;
}

export function ExperimentCollection({
  initialState,
  activeTab,
}: ExperimentCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Experiment View"
      title="Experiments"
      tabs={[
        { key: "experiments", label: "Experiments", icon: viewIcons.experiments },
        { key: "biosets", label: "Biosets", icon: viewIcons.biosets },
      ]}
      activeTab={activeTab}
      defaultTab="experiments"
      guideUrl={guideUrls.experiments}
      layout="fill"
    >
      {activeTab === "biosets" ? (
        <ExperimentBiosetCollection experimentState={initialState} />
      ) : (
        <ExperimentResourceCollection
          initialState={initialState}
          keywordMode="refine"
          serverKeywordMode="exact"
        />
      )}
    </EntityViewShell>
  );
}
