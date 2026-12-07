import { Suspense, type ReactNode } from "react";

import { GeoDistribution } from "@/components/organisms/geo-distribution/geo-distribution";
import { GeoDistributionSkeleton } from "@/components/organisms/geo-distribution/geo-distribution-skeleton";
import type { GeoDistributionAccent } from "@/components/organisms/geo-distribution/types";
import { MetadataDistributions } from "@/components/organisms/metadata-distributions/metadata-distributions";
import { MetadataDistributionsSkeleton } from "@/components/organisms/metadata-distributions/metadata-distributions-skeleton";
import { ReferenceGenomes } from "@/components/organisms/reference-genomes/reference-genomes";
import { ReferenceGenomesSkeleton } from "@/components/organisms/reference-genomes/reference-genomes-skeleton";
import type { GenomeScopeProps } from "@/components/organisms/shared/genome-scope-props";
import { withSectionError } from "@/components/organisms/shared/with-section-error";
import { TaxonomySummary } from "@/components/organisms/taxonomy-summary/taxonomy-summary";
import { TaxonomySummarySkeleton } from "@/components/organisms/taxonomy-summary/taxonomy-summary-skeleton";
import type { OrganismLandingConfig } from "@/components/organisms/types";
import type { GenomeListLink } from "@/lib/genome-view";
import {
  taxonOverviewChartViewType,
  type OverviewChartViewType,
} from "@/lib/overview-charts";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";

interface OverviewViewProps {
  config: OrganismLandingConfig;
  taxon: OrganismTaxonomy | null;
  showAmr?: boolean;
}

interface GenomeOverviewSectionsProps {
  scope: GenomeScopeProps;
  accent: GeoDistributionAccent;
  metadataFields: string[];
  showAmr?: boolean;
  hideEmptyAmr?: boolean;
  /** The Genomes tab the metadata charts link into. */
  genomeList: GenomeListLink;
  /** Rendered above the map, e.g. the Taxonomy page's taxon summary. */
  summary?: ReactNode;
  /** Which overview's hidden charts the Metadata Distributions menu reads and writes. */
  viewType: OverviewChartViewType;
}

async function MetadataDistributionsBoundary({
  scope,
  metadataFields,
  showAmr,
  hideEmptyAmr,
  genomeList,
  viewType,
}: Pick<
  GenomeOverviewSectionsProps,
  | "scope"
  | "metadataFields"
  | "showAmr"
  | "hideEmptyAmr"
  | "genomeList"
  | "viewType"
>) {
  return withSectionError("Metadata distributions", () =>
    MetadataDistributions({
      ...scope,
      fields: metadataFields,
      showAmr,
      hideEmptyAmr,
      genomeList,
      viewType,
    }),
  );
}

async function GeoDistributionBoundary({
  scope,
  accent,
}: Pick<GenomeOverviewSectionsProps, "scope" | "accent">) {
  return withSectionError("Geographic distribution", () =>
    GeoDistribution({ ...scope, accent }),
  );
}

async function ReferenceGenomesBoundary({
  scope,
  genomeList,
}: Pick<GenomeOverviewSectionsProps, "scope" | "genomeList">) {
  return withSectionError("Reference genomes", () =>
    ReferenceGenomes({ ...scope, genomeList }),
  );
}

/** The genome sections of an overview, each streaming behind its own skeleton and failing on its own. */
export function GenomeOverviewSections({
  scope,
  accent,
  metadataFields,
  showAmr,
  hideEmptyAmr,
  genomeList,
  summary,
  viewType,
}: GenomeOverviewSectionsProps) {
  return (
    // The summary tiles are not a titled section: they sit on the flow gap under the
    // header, as the header sits on the page, and the titled sections below them
    // stack 24px apart.
    <div className="flex flex-col gap-flow">
      {summary}

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-flow xl:max-h-167 xl:flex-row xl:items-stretch">
          <section className="flex w-full flex-col xl:w-[70%]">
            <Suspense fallback={<GeoDistributionSkeleton />}>
              <GeoDistributionBoundary scope={scope} accent={accent} />
            </Suspense>
          </section>

          <section className="flex w-full flex-col xl:w-[30%] xl:min-w-0">
            <Suspense fallback={<ReferenceGenomesSkeleton />}>
              <ReferenceGenomesBoundary scope={scope} genomeList={genomeList} />
            </Suspense>
          </section>
        </div>

        <Suspense fallback={<MetadataDistributionsSkeleton />}>
          <MetadataDistributionsBoundary
            scope={scope}
            metadataFields={metadataFields}
            showAmr={showAmr}
            hideEmptyAmr={hideEmptyAmr}
            genomeList={genomeList}
            viewType={viewType}
          />
        </Suspense>
      </div>
    </div>
  );
}

export function makeOverviewView({ config, taxon, showAmr }: OverviewViewProps) {
  async function TaxonomySummaryBoundary() {
    return withSectionError("Taxonomy summary", () =>
      TaxonomySummary({ taxonId: config.taxonId, taxon }),
    );
  }

  function OverviewView() {
    return (
      <GenomeOverviewSections
        scope={{ taxonId: config.taxonId }}
        accent={config.accent}
        metadataFields={config.metadataFields}
        showAmr={showAmr}
        viewType={taxonOverviewChartViewType(config.accent)}
        genomeList={{
          pathname: `/taxonomy/${String(config.taxonId)}`,
          params: { tab: "genomes" },
        }}
        summary={
          <Suspense fallback={<TaxonomySummarySkeleton />}>
            <TaxonomySummaryBoundary />
          </Suspense>
        }
      />
    );
  }

  return OverviewView;
}
