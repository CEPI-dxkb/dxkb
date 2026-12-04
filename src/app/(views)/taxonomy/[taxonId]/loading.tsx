import { LandingNavSkeleton } from "@/components/organisms/landing-shell/landing-nav-skeleton";
import { MetadataDistributionsSkeleton } from "@/components/organisms/metadata-distributions/metadata-distributions-skeleton";
import { TaxonomySummarySkeleton } from "@/components/organisms/taxonomy-summary/taxonomy-summary-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function TaxonLoading() {
  return (
    <div
      className="mx-auto flex min-h-0 w-full flex-1 flex-row gap-flow px-gutter"
      role="status"
      aria-label="Loading taxon"
    >
      <LandingNavSkeleton />
      <div className="flex min-w-0 flex-1 flex-col">
        <Skeleton className="h-17.5 rounded-lg sm:h-19.5" />
        <div className="flex flex-col gap-flow py-flow">
          <TaxonomySummarySkeleton />
          <MetadataDistributionsSkeleton />
        </div>
      </div>
    </div>
  );
}
