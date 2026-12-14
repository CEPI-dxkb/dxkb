"use client";

import { useEffect } from "react";
import { PanelBandPlaceholder } from "@/components/detail-panel/panel-band-placeholder";
import { PanelLoadError } from "@/components/detail-panel/panel-load-error";
import { lazyModule } from "@/lib/lazy-module";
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
      <PanelLoadError
        title="Item details could not be loaded"
        error={error}
        fallback={panelErrorFallback}
        retrying={retrying}
        onRetry={() => {
          void panelModule.preload();
        }}
      />
    );
  }
  return <PanelBandPlaceholder label="Loading item details" />;
}
