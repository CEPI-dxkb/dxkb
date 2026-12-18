import type { ReactNode } from "react";
import {
  EntityViewShell,
  type EntityViewTab,
} from "@/components/views/entity-view-shell";

interface SingleCollectionViewProps {
  viewLabel: string;
  title: string;
  tab: EntityViewTab;
  guideUrl: string;
  children: ReactNode;
}

export function SingleCollectionView({
  viewLabel,
  title,
  tab,
  guideUrl,
  children,
}: SingleCollectionViewProps) {
  return (
    <EntityViewShell
      viewLabel={viewLabel}
      title={title}
      tabs={[tab]}
      activeTab={tab.key}
      defaultTab={tab.key}
      guideUrl={guideUrl}
      layout="fill"
    >
      {children}
    </EntityViewShell>
  );
}
