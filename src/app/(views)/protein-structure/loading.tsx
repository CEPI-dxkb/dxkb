import { Skeleton } from "@/components/ui/skeleton";

export default function ProteinStructureLoading() {
  return (
    <div className="flex flex-1 flex-col gap-flow px-gutter pb-flow" role="status" aria-label="Loading protein structures">
      <Skeleton className="h-17.5 w-full rounded-lg sm:h-19.5" />
      <Skeleton className="min-h-96 w-full flex-1" />
    </div>
  );
}
