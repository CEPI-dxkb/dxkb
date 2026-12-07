"use client";

import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { TaxonomyResourceCollection } from "@/components/views/taxonomy-resource-collection";
import type { CollectionState } from "@/lib/views/collection-state";
import { guideUrls } from "@/lib/guides/guide-urls";

interface TaxonomyCollectionProps {
  initialState: CollectionState;
}

export function TaxonomyCollection({ initialState }: TaxonomyCollectionProps) {
  return (
    <EntityViewShell
      viewLabel="Taxonomy View"
      title="Taxa"
      tabs={[{ key: "taxons", label: "Taxa", icon: viewIcons.taxonomy }]}
      activeTab="taxons"
      defaultTab="taxons"
      guideUrl={guideUrls.taxonomy}
      layout="fill"
    >
      <TaxonomyResourceCollection initialState={initialState} />
    </EntityViewShell>
  );
}
