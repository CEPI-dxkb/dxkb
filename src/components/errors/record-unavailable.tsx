import { PageHeaderCrumbs } from "@/components/headers/page-header";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { viewIcons } from "@/components/views/view-icons";

import { ErrorPanel } from "./error-panel";
import { RefreshRetryButton } from "./retry-button";

interface RecordUnavailableProps {
  viewLabel: string;
  recordLabel: string;
  recordId: string;
  message: string;
  collectionHref: string;
  collectionLabel: string;
}

export function RecordUnavailable({
  viewLabel,
  recordLabel,
  recordId,
  message,
  collectionHref,
  collectionLabel,
}: RecordUnavailableProps) {
  const title = `${recordLabel} ${recordId}`;
  return (
    <EntityViewShell
      viewLabel={viewLabel}
      title={title}
      breadcrumbs={
        <PageHeaderCrumbs
          items={[{ label: collectionLabel, href: collectionHref }]}
        />
      }
      tabs={[{ key: "overview", label: "Overview", icon: viewIcons.overview }]}
      activeTab="overview"
      defaultTab="overview"
    >
      <ErrorPanel
        headingLevel="h2"
        title={`${title} could not be loaded`}
        message={message}
        retry={<RefreshRetryButton />}
        backHref={collectionHref}
        backLabel={`Browse ${collectionLabel.toLowerCase()}`}
      />
    </EntityViewShell>
  );
}
