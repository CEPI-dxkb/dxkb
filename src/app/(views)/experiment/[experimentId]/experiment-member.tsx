import type { ReactNode } from "react";
import {
  PageHeaderCrumbs,
  PageHeaderDetails,
} from "@/components/headers/page-header";
import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { LazyResourceChildCollection } from "@/components/organisms/taxon-views/lazy-tab-roots";
import {
  experimentBiosetRql,
  experimentTabs,
  type ExperimentTab,
  type ExperimentViewRecord,
} from "@/lib/experiment-view";
import { guideUrls } from "@/lib/guides/guide-urls";
import { ExperimentOverview } from "./experiment-overview";

const icons: Record<ExperimentTab, ReactNode> = {
  overview: viewIcons.overview,
  biosets: viewIcons.biosets,
};

/** The experiment's own title, then its study's: the h1 is the bare ID. */
function experimentHeaderDetails(experiment: ExperimentViewRecord): string[] {
  const details = [
    experiment.exp_title || experiment.exp_name,
    experiment.study_title || experiment.study_name,
  ].filter((value): value is string => Boolean(value));
  return details.filter((value, index) => details.indexOf(value) === index);
}

interface ExperimentMemberProps {
  experiment: ExperimentViewRecord;
  activeTab: ExperimentTab;
}

export function ExperimentMember({
  experiment,
  activeTab,
}: ExperimentMemberProps) {
  const content =
    activeTab === "biosets" ? (
      <LazyResourceChildCollection
        urlKey="biosets"
        resource="bioset"
        label="Biosets"
        idField="bioset_id"
        rql={experimentBiosetRql(experiment.exp_id)}
        defaultSort="bioset_id:asc"
      />
    ) : (
      <ExperimentOverview experiment={experiment} />
    );
  const details = experimentHeaderDetails(experiment);
  return (
    <EntityViewShell
      viewLabel="Experiment View"
      title={experiment.exp_id}
      breadcrumbs={
        <PageHeaderCrumbs
          items={[{ label: "Experiments", href: "/experiment" }]}
        />
      }
      headerContent={
        details.length > 0 ? (
          <PageHeaderDetails items={details} />
        ) : (
          `Experiment ${experiment.exp_id}`
        )
      }
      metadataSummary={
        activeTab === "overview" ? (
          <div className="mt-flow flex flex-wrap gap-x-6 gap-y-1 rounded-lg border bg-card px-4 py-3 text-sm">
            <span>
              <strong>Type:</strong> {experiment.exp_type ?? "Not available"}
            </span>
            <span>
              <strong>Technique:</strong>{" "}
              {experiment.measurement_technique ?? "Not available"}
            </span>
            <span>
              <strong>Biosets:</strong> {experiment.biosets ?? "Not available"}
            </span>
          </div>
        ) : undefined
      }
      tabs={experimentTabs.map((tab) => ({ ...tab, icon: icons[tab.key] }))}
      activeTab={activeTab}
      defaultTab="overview"
      guideUrl={guideUrls.experiments}
      downloadSubject={`experiment-${experiment.exp_id}`}
      serverTab
      layout={activeTab === "overview" ? "scroll" : "fill"}
    >
      {content}
    </EntityViewShell>
  );
}
