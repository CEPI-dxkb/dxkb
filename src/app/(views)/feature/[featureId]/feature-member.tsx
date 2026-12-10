import { Suspense, use, type ReactNode } from "react";
import { CompareRegionPanel } from "@/components/compare-region";
import { GenomeBrowserPanel } from "@/components/genome-browser";
import {
  PageHeaderCrumbs,
  PageHeaderDetails,
} from "@/components/headers/page-header";
import { diffTabAvailability } from "@/components/organisms/landing-shell/tab-availability-delta";
import { viewIcons } from "@/components/views/view-icons";
import { EntityViewShell } from "@/components/views/entity-view-shell";
import { FastaDownloadButtons } from "@/components/views/fasta-download-buttons";
import { ProteinStructureResourceCollection } from "@/components/views/protein-structure-resource-collection";
import { ResourceChildCollection } from "@/components/views/resource-child-collection";
import {
  buildFeatureTabs,
  type CompareRegionAvailability,
  type CompareRegionLookup,
  currentCompareRegionAvailability,
  featureFastaTypes,
  featureGenomeBrowserTarget,
  featureHeaderParts,
  type FeatureTab,
  type FeatureViewRecord,
} from "@/lib/feature-view";
import { featureProteinStructureRql } from "@/lib/protein-structure-view";
import type { LineageCrumb } from "@/lib/taxonomy-view";
import {
  featureDomainsRql,
  featureInteractionsRql,
  interactionColumns,
} from "@/lib/views/child-resources";
import { genomeHref, taxonomyHref } from "@/lib/views/hrefs";
import { guideUrls } from "@/lib/guides/guide-urls";
import { FeatureOverview } from "./feature-overview";

const featureTabIcons: Record<FeatureTab, ReactNode> = {
  overview: viewIcons.overview,
  "genome-browser": viewIcons.genomeBrowser,
  "compare-region": viewIcons.compareRegion,
  interactions: viewIcons.interactions,
  domains: viewIcons.domainsAndMotifs,
  structures: viewIcons.proteinStructures,
};

function featureRailTabs(
  feature: FeatureViewRecord,
  compare: CompareRegionAvailability,
) {
  return buildFeatureTabs(feature, compare).map((tab) => ({
    ...tab,
    icon: featureTabIcons[tab.key],
  }));
}

interface CrumbTrailProps {
  feature: FeatureViewRecord;
  lineage: readonly LineageCrumb[];
}

function CrumbTrail({ feature, lineage }: CrumbTrailProps) {
  const crumbs = lineage.map(({ taxonId, name }) => ({
    href: taxonomyHref(taxonId),
    label: name,
  }));
  if (feature.genome_id) {
    crumbs.push({
      href: genomeHref(feature.genome_id),
      label: feature.genome_name || feature.genome_id,
    });
  }
  return <PageHeaderCrumbs items={crumbs} />;
}

function LineageCrumbTrail({
  feature,
  lineage,
}: {
  feature: FeatureViewRecord;
  lineage: Promise<readonly LineageCrumb[]>;
}) {
  return <CrumbTrail feature={feature} lineage={use(lineage)} />;
}

/**
 * The feature's ancestors: the lineage streams in, so the trail holds the
 * genome alone until it lands.
 */
function breadcrumbs(
  feature: FeatureViewRecord,
  lineage: Promise<readonly LineageCrumb[]>,
) {
  return (
    <Suspense fallback={<CrumbTrail feature={feature} lineage={[]} />}>
      <LineageCrumbTrail feature={feature} lineage={lineage} />
    </Suspense>
  );
}

interface FeatureMemberProps {
  feature: FeatureViewRecord;
  /**
   * The Compare Region tab's gene (the feature's own BRC ID or its PATRIC
   * counterpart's), or why there is none. A promise while the counterpart
   * lookup runs, so it holds the tab rail, not the page; the page awaits it
   * whenever the Compare Region tab itself is open.
   */
  compare: CompareRegionLookup;
  /** A promise, so a slow taxonomy lookup holds the breadcrumb, not the page. */
  lineage: Promise<readonly LineageCrumb[]>;
  activeTab: FeatureTab;
}

export function FeatureMember({
  feature,
  compare,
  lineage,
  activeTab,
}: FeatureMemberProps) {
  const browserTarget = featureGenomeBrowserTarget(feature);
  const compareNow = currentCompareRegionAvailability(compare);
  const comparePeg = compareNow.peg;
  const content =
    activeTab === "genome-browser" && browserTarget ? (
      <GenomeBrowserPanel
        genomeId={browserTarget.genomeId}
        focus={browserTarget.focus}
      />
    ) : activeTab === "compare-region" && comparePeg ? (
      <CompareRegionPanel patricId={comparePeg} />
    ) : activeTab === "interactions" ? (
      <ResourceChildCollection
        urlKey="interactions"
        resource="ppi"
        label="Interactions"
        idField="id"
        rql={featureInteractionsRql(feature.feature_id)}
        columns={interactionColumns}
        defaultSort="id:asc"
      />
    ) : activeTab === "domains" ? (
      <ResourceChildCollection
        urlKey="domains"
        resource="protein_feature"
        label="Domains and Motifs"
        idField="id"
        rql={featureDomainsRql(feature.feature_id)}
        defaultSort="unsorted"
      />
    ) : activeTab === "structures" ? (
      <ProteinStructureResourceCollection
        baseRql={featureProteinStructureRql(feature)}
        enableFacets={false}
        keywordMode="loaded"
      />
    ) : (
      <FeatureOverview feature={feature} />
    );
  const tabs = featureRailTabs(feature, compareNow);
  // Never rejects: `resolveCompareRegionAvailability` answers a failed lookup
  // with its reason. Stream only the availability delta so Lucide icons are
  // never serialized twice over the RSC stream.
  const streamedAvailability =
    compare instanceof Promise
      ? compare.then((answer) =>
          diffTabAvailability(tabs, buildFeatureTabs(feature, answer)),
        )
      : undefined;
  // `name` is `featureDisplayName`; the identifiers that differ from it follow.
  const { name, details } = featureHeaderParts(feature);
  const fastaTypes = featureFastaTypes(feature);
  return (
    <EntityViewShell
      viewLabel="Feature View"
      title={name}
      breadcrumbs={breadcrumbs(feature, lineage)}
      headerContent={
        details.length > 0 ? <PageHeaderDetails items={details} /> : undefined
      }
      metadataActions={
        fastaTypes.length > 0 ? (
          <FastaDownloadButtons
            mode="view"
            resource="genome_feature"
            ids={[feature.feature_id]}
            types={fastaTypes}
            fileNameBase={name}
          />
        ) : undefined
      }
      metadataSummary={
        activeTab === "overview" ? (
          <div className="mt-flow flex flex-wrap gap-x-6 gap-y-1 rounded-lg border bg-card px-4 py-3 text-sm">
            <span>
              <strong>Type:</strong> {feature.feature_type ?? "Not available"}
            </span>
            <span>
              <strong>Annotation:</strong>{" "}
              {feature.annotation ?? "Not available"}
            </span>
            <span>
              <strong>Location:</strong> {feature.location ?? "Not available"}
            </span>
          </div>
        ) : undefined
      }
      tabs={tabs}
      streamedAvailability={streamedAvailability}
      activeTab={activeTab}
      defaultTab="overview"
      guideUrl={guideUrls.features}
      // The name the header's FASTA buttons save under.
      downloadSubject={name}
      serverTab
      layout={activeTab === "overview" ? "scroll" : "fill"}
    >
      {content}
    </EntityViewShell>
  );
}
