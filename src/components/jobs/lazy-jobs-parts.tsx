"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { lazyModule } from "@/lib/lazy-module";
import { loadOnce } from "@/lib/load-once";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";

/**
 * The Jobs page's parts that wait for a first use, so they stay out of
 * `/jobs`' first load: the details panel (its log sections and job details)
 * loads when the first job is selected, or earlier when the pointer enters the
 * list or the list takes focus, and the Kill dialog on its first open, or
 * earlier on the Kill tile's hover or focus, as the collection dialogs do
 * (`src/components/views/lazy-collection-dialogs.tsx`).
 */

// Drawn without Suspense (`lazyModule`), so a panel whose chunk is already in
// shows at once rather than after React's 300 ms fallback hold.
const detailsPanelModule = lazyModule(() => import("./jobs-detail-panel"));

/** Starts the details panel's chunk; settles when it loads or fails, never rejects. */
export function preloadJobDetailsPanel(): Promise<void> {
  return detailsPanelModule.preload();
}

const panelErrorFallback = "The details panel did not load.";

/**
 * One selected job's details panel. Until its chunk is in, a stand-in holds the
 * band's place (its height for a one-line title), so nothing moves when the
 * panel arrives; a failed load says why, with a Retry.
 */
export function LazyJobDetailsPanel({ job }: { job: JobListItem }) {
  const { module, error } = detailsPanelModule.useLoad();
  useEffect(() => {
    void detailsPanelModule.preload();
  }, []);

  if (module) return <module.JobDetailsPanel job={job} />;
  if (error !== undefined) {
    return (
      <div className="p-3">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Job details could not be loaded</AlertTitle>
          <AlertDescription>
            <p>{formatUserFacingErrorMessage(error, panelErrorFallback)}</p>
            <QueryRetryButton
              retrying={false}
              onRetry={() => {
                void detailsPanelModule.preload();
              }}
            />
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  return (
    <div data-testid="panel-band-placeholder" aria-busy="true">
      <div className="flex flex-col gap-2.5 border-b bg-foreground/5 px-3 pt-2 pb-3">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-10 shrink-0" />
          <div className="flex flex-col gap-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        <Skeleton className="h-5 w-28" />
      </div>
      <span className="sr-only">Loading job details</span>
    </div>
  );
}

// One import, shared by the preload and the render's load (`loadOnce`).
const loadKillDialog = loadOnce(() => import("./kill-jobs-dialog"));

/** Mounted on the first Kill press and kept, so it plays its close animation. */
export const LazyKillJobsDialog = dynamic(
  () => loadKillDialog().then((module) => module.KillJobsDialog),
  { ssr: false },
);

/** Starts the Kill dialog's chunk before its first open. A failed load is left to the render, which reports it. */
export function preloadKillJobsDialog(): void {
  loadKillDialog().catch(() => undefined);
}
