"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { lazyModule } from "@/lib/lazy-module";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import type { WorkspacePanelProps } from "./workspace-panel";

/**
 * The Workspace's details panel (its band, Preview, Details, Sharing and Folder usage sections)
 * waits for a first use, so it stays out of the Workspace's first load: it loads when the first
 * item is selected, or earlier when the pointer enters the table or the table takes focus, as the
 * Jobs page's panel does (`src/components/jobs/lazy-jobs-parts.tsx`).
 */

// Drawn without Suspense (`lazyModule`), so a panel whose chunk is already in shows at once
// rather than after React's 300 ms fallback hold.
const panelModule = lazyModule(() => import("./workspace-panel"));

/** Starts the details panel's chunk; settles when it loads or fails, never rejects. */
export function preloadWorkspacePanel(): Promise<void> {
  return panelModule.preload();
}

const panelErrorFallback = "The details panel did not load.";

/**
 * `WorkspacePanel` with its chunk loaded on first use. Until it is in, a stand-in holds the place
 * of a private item's band (emblem, kicker and one-line title, with no chips row, which only a
 * Public, Shared or Favorite item draws); a failed load says why, with a Retry.
 */
export function LazyWorkspacePanel(props: WorkspacePanelProps) {
  const { module, error, retrying } = panelModule.useLoad();
  useEffect(() => {
    void panelModule.preload();
  }, []);

  if (module) return <module.WorkspacePanel {...props} />;
  if (error !== undefined) {
    return (
      <div className="p-3">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Item details could not be loaded</AlertTitle>
          <AlertDescription>
            <p>{formatUserFacingErrorMessage(error, panelErrorFallback)}</p>
            <QueryRetryButton
              retrying={retrying}
              onRetry={() => {
                void panelModule.preload();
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
      </div>
      <span className="sr-only">Loading item details</span>
    </div>
  );
}
