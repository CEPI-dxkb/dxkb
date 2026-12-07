import { Skeleton } from "@/components/ui/skeleton";

export default function DomainsAndMotifsLoading() {
  return (
    <div
      className="flex flex-1 flex-col gap-flow px-gutter pb-flow"
      role="status"
      aria-label="Loading domains and motifs"
    >
      <Skeleton className="h-17.5 w-full rounded-lg sm:h-19.5" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="min-h-96 w-full flex-1" />
    </div>
  );
}
