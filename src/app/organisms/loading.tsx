import { DataSummarySkeleton } from "@/components/organisms/data-summary/data-summary-skeleton";
import { LandingNavSkeleton } from "@/components/organisms/landing-shell/landing-nav-skeleton";
import { MetadataDistributionsSkeleton } from "@/components/organisms/metadata-distributions/metadata-distributions-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

// Organism pages await taxonomy before rendering, so without this a client
// navigation cannot commit until the fetch returns.
export default function OrganismsLoading() {
  return (
    <div
      className="mx-auto flex min-h-0 w-full flex-1 flex-row gap-flow px-gutter"
      role="status"
      aria-label="Loading organism data"
    >
      <LandingNavSkeleton />
      <div className="flex min-w-0 flex-1 flex-col">
        <Skeleton className="h-17.5 rounded-lg sm:h-19.5" />
        <div className="flex flex-col gap-flow py-flow">
          <DataSummarySkeleton />
          <MetadataDistributionsSkeleton />
        </div>
      </div>
    </div>
  );
}
