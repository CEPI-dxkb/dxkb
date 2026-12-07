import { PageHeaderCrumbs } from "@/components/headers/page-header";
import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { serologyTabs, type SerologyViewRecord } from "@/lib/serology-view";
import { displaySummary } from "@/lib/views/summary";
import { guideUrls } from "@/lib/guides/guide-urls";
import { SerologyOverview } from "./serology-overview";

interface SerologyMemberProps {
  serology: SerologyViewRecord;
}

export function SerologyMember({ serology }: SerologyMemberProps) {
  return (
    <EntityViewShell
      viewLabel="Serology View"
      title={serology.sample_identifier}
      breadcrumbs={
        <PageHeaderCrumbs items={[{ label: "Serology", href: "/serology" }]} />
      }
      headerContent={serology.test_type || "Serology sample"}
      metadataSummary={
        <div className="mt-flow flex flex-wrap gap-x-6 gap-y-1 rounded-lg border bg-card px-4 py-3 text-sm">
          <span>
            <strong>Test type:</strong> {displaySummary(serology.test_type)}
          </span>
          <span>
            <strong>Result:</strong> {displaySummary(serology.test_result)}
          </span>
          <span>
            <strong>Interpretation:</strong>{" "}
            {displaySummary(serology.test_interpretation)}
          </span>
        </div>
      }
      tabs={serologyTabs.map((tab) => ({
        ...tab,
        icon: viewIcons.overview,
      }))}
      activeTab="overview"
      defaultTab="overview"
      guideUrl={guideUrls.serology}
      layout="scroll"
    >
      <SerologyOverview serology={serology} />
    </EntityViewShell>
  );
}
