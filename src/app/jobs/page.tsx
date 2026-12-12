"use client";

import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { JobsBrowser } from "@/components/jobs/jobs-browser";

/**
 * The page's own box (`JobsBrowser`'s root) with the title-only header card's height reserved, so
 * nothing moves when the header renders, then the table card beside the details panel.
 */
function JobsPageSkeleton() {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-flow px-gutter py-flow"
      role="status"
      aria-label="Loading jobs"
    >
      <Skeleton className="h-17.5 w-full rounded-lg sm:h-19.5" />
      <div className="flex min-h-0 flex-1 gap-1.5">
        <Skeleton className="min-h-0 flex-1 rounded" />
        {/* The details panel: open by default, about a fifth of the row. */}
        <Skeleton className="w-1/5 min-w-48 rounded-lg" />
      </div>
    </div>
  );
}

export default function JobsPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Suspense fallback={<JobsPageSkeleton />}>
        <JobsBrowser />
      </Suspense>
    </div>
  );
}
