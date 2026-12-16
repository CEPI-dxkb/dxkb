import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import {
  PageHeaderCrumbs,
  PageHeaderDetails,
  type PageHeaderCrumb,
} from "@/components/headers/page-header";
import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { LazyResourceChildCollection } from "@/components/organisms/taxon-views/lazy-tab-roots";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  epitopeAssayColumns,
  epitopeAssayRql,
  epitopeTabs,
  type EpitopeTab,
  type EpitopeViewRecord,
} from "@/lib/epitope-view";
import { cn } from "@/lib/utils";
import { taxonomyHref } from "@/lib/views/hrefs";
import { isTaxonId } from "@/lib/taxonomy-view";
import { guideUrls } from "@/lib/guides/guide-urls";
import { EpitopeOverview } from "./epitope-overview";

const icons: Record<EpitopeTab, ReactNode> = {
  overview: viewIcons.overview,
  assays: viewIcons.assays,
};

interface EpitopeMemberProps {
  epitope: EpitopeViewRecord;
  activeTab: EpitopeTab;
}

/** The epitope's sequence, then its protein (or its type): the h1 is the bare IEDB ID. */
function epitopeHeaderDetails(epitope: EpitopeViewRecord): string[] {
  return [
    epitope.epitope_sequence,
    epitope.protein_name || epitope.epitope_type,
  ].filter((value): value is string => Boolean(value));
}

/** The collection, then the epitope's organism when it has a valid taxon. */
function epitopeCrumbs(epitope: EpitopeViewRecord): PageHeaderCrumb[] {
  const crumbs: PageHeaderCrumb[] = [{ label: "Epitopes", href: "/epitope" }];
  const taxonId = String(epitope.taxon_id);
  if (isTaxonId(taxonId)) {
    crumbs.push({
      label: epitope.organism || `Taxonomy ${taxonId}`,
      href: taxonomyHref(taxonId),
    });
  }
  return crumbs;
}

export function EpitopeMember({ epitope, activeTab }: EpitopeMemberProps) {
  const content =
    activeTab === "assays" ? (
      <LazyResourceChildCollection
        urlKey="assays"
        resource="epitope_assay"
        label="Assays"
        idField="assay_id"
        rql={epitopeAssayRql(epitope.epitope_id)}
        columns={epitopeAssayColumns}
        defaultSort="assay_id:asc"
      />
    ) : (
      <EpitopeOverview epitope={epitope} />
    );
  const tabs = epitopeTabs.map((tab) => ({ ...tab, icon: icons[tab.key] }));
  const details = epitopeHeaderDetails(epitope);
  return (
    <EntityViewShell
      viewLabel="Epitope View"
      title={epitope.epitope_id}
      breadcrumbs={<PageHeaderCrumbs items={epitopeCrumbs(epitope)} />}
      headerContent={
        details.length > 0 ? (
          <PageHeaderDetails items={details} />
        ) : (
          `Epitope ${epitope.epitope_id}`
        )
      }
      metadataSummary={
        activeTab === "overview" ? (
          <div className="mt-flow flex flex-wrap gap-x-6 gap-y-1 rounded-lg border bg-card px-4 py-3 text-sm">
            <span>
              <strong>Type:</strong> {epitope.epitope_type ?? "Not available"}
            </span>
            <span>
              <strong>Organism:</strong> {epitope.organism ?? "Not available"}
            </span>
            <span>
              <strong>Assays:</strong> {epitope.total_assays ?? "Not available"}
            </span>
          </div>
        ) : undefined
      }
      metadataActions={
        <a
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "gap-2",
          )}
          href={`https://www.iedb.org/epitope/${encodeURIComponent(epitope.epitope_id)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          View in IEDB <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      }
      tabs={tabs}
      activeTab={activeTab}
      defaultTab="overview"
      guideUrl={guideUrls.epitopes}
      downloadSubject={`epitope-${epitope.epitope_id}`}
      serverTab
      layout={activeTab === "overview" ? "scroll" : "fill"}
    >
      {content}
    </EntityViewShell>
  );
}
