import { Suspense, type ReactNode } from "react";

import { DataSummary } from "@/components/organisms/data-summary/data-summary";
import { DataSummarySkeleton } from "@/components/organisms/data-summary/data-summary-skeleton";
import { MetadataDistributions } from "@/components/organisms/metadata-distributions/metadata-distributions";
import { MetadataDistributionsSkeleton } from "@/components/organisms/metadata-distributions/metadata-distributions-skeleton";
import type { GenomeScopeProps } from "@/components/organisms/shared/genome-scope-props";
import { withSectionError } from "@/components/organisms/shared/with-section-error";

interface LandingOverviewProps {
  /** The landing page the summary tiles and the charts link into, e.g. `/organisms/bacteria`. */
  pathname: string;
  summaryTaxonIds: readonly number[];
  metadataScope: GenomeScopeProps;
  metadataFields: string[];
  /** The titled sections above the metadata charts, in order. */
  children: ReactNode;
}

export async function DataSummaryBoundary({
  taxonIds,
  pathname,
}: {
  taxonIds: readonly number[];
  pathname: string;
}) {
  return withSectionError("Data summary", () =>
    DataSummary({ taxonIds, pathname }),
  );
}

export async function MetadataDistributionsBoundary({
  scope,
  fields,
  pathname,
}: {
  scope: GenomeScopeProps;
  fields: string[];
  pathname: string;
}) {
  return withSectionError("Metadata distributions", () =>
    MetadataDistributions({
      ...scope,
      fields,
      genomeList: { pathname, params: { tab: "genomes" } },
    }),
  );
}

export function LandingOverview({
  pathname,
  summaryTaxonIds,
  metadataScope,
  metadataFields,
  children,
}: LandingOverviewProps) {
  return (
    // The KPI tiles sit on the flow gap under the header card; the titled sections below them stack 24px apart.
    <div className="flex flex-col gap-flow">
      <Suspense fallback={<DataSummarySkeleton />}>
        <DataSummaryBoundary taxonIds={summaryTaxonIds} pathname={pathname} />
      </Suspense>

      <div className="flex min-w-0 flex-col gap-6">
        {children}

        <Suspense fallback={<MetadataDistributionsSkeleton />}>
          <MetadataDistributionsBoundary
            scope={metadataScope}
            fields={metadataFields}
            pathname={pathname}
          />
        </Suspense>
      </div>
    </div>
  );
}
