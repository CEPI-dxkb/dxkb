import { Skeleton } from "@/components/ui/skeleton";

export default function JobLoading() {
  return (
    <div
      className="flex w-full flex-col gap-4 p-4"
      role="status"
      aria-label="Loading job"
    >
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}
