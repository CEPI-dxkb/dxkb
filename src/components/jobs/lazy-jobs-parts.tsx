"use client";

import { useEffect } from "react";
import { PanelBandPlaceholder } from "@/components/detail-panel/panel-band-placeholder";
import { PanelLoadError } from "@/components/detail-panel/panel-load-error";
import {
  LazyDialog,
  useDialogModulePending,
} from "@/components/shared/lazy-dialog";
import { lazyModule } from "@/lib/lazy-module";
import type { JobListItem } from "@/types/workspace";
import type { KillJobsDialogProps } from "./kill-jobs-dialog";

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
  const { module, error, retrying } = detailsPanelModule.useLoad();
  useEffect(() => {
    void detailsPanelModule.preload();
  }, []);

  if (module) return <module.JobDetailsPanel job={job} />;
  if (error !== undefined) {
    return (
      <PanelLoadError
        title="Job details could not be loaded"
        error={error}
        fallback={panelErrorFallback}
        retrying={retrying}
        onRetry={() => {
          void detailsPanelModule.preload();
        }}
      />
    );
  }
  // A job's band has chips (its status), so the stand-in holds their row too.
  return <PanelBandPlaceholder label="Loading job details" chips />;
}

// Not `next/dynamic`: `React.lazy` keeps a failed import for good, and its throw would reach the
// route's error boundary and take the list with it. `lazyModule` records the failure, `LazyDialog`
// reports it, and the next attempt loads again.
const killDialogModule = lazyModule(() => import("./kill-jobs-dialog"));

/**
 * Mounted on the first Kill press and kept, so it plays its close animation. Until the dialog's
 * chunk is in nothing shows, and a failed load opens a small dialog in its place with the reason
 * and a Retry (`LazyDialog`), so the list and its selection stay.
 */
export function LazyKillJobsDialog(props: KillJobsDialogProps) {
  return (
    <LazyDialog
      dialog={killDialogModule}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Kill"
      note="Nothing was killed."
    >
      {(module) => <module.KillJobsDialog {...props} />}
    </LazyDialog>
  );
}

/**
 * Starts the Kill dialog's chunk before its first open; settles when it loads or fails, never
 * rejects. A failed load is recorded for the dialog to report.
 */
export function preloadKillJobsDialog(): Promise<void> {
  return killDialogModule.preload();
}

/**
 * Whether the Kill dialog is open with its chunk still on its way, for the Kill tile: it spins from
 * the press until the dialog mounts (or its failure dialog opens).
 */
export function useKillJobsDialogPending(open: boolean): boolean {
  return useDialogModulePending(open ? killDialogModule : null);
}
