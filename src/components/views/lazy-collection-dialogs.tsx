"use client";

import { LazyDialog, useDialogModulePending } from "@/components/shared/lazy-dialog";
import type { SelectionToGroupDialogProps } from "@/components/workspace/selection-to-group-dialog";
import { lazyModule } from "@/lib/lazy-module";
import type { CollectionCopyDialogProps } from "./collection-copy-dialog";
import type { FastaViewerDialogProps } from "./fasta-viewer-dialog";
import type { SelectionServiceChooserProps } from "./selection-service-chooser";
import type { TaxonomyServiceChooserProps } from "./taxonomy-service-chooser";

// The collection dialogs load on first open: a static import would put the FASTA
// viewer, the services choosers, the copy dialog and the group dialog in every
// collection route's first-load chunk. Each caller mounts its dialog only after
// its first open and preloads the chunk on its tile's hover, focus and press.
// Drawn without Suspense (`LazyDialog`), so a dialog paints in the commit its
// code lands in, and a failed load opens a failure dialog with a Retry rather
// than reaching the route's error boundary.
const dialogs = {
  fasta: lazyModule(() => import("./fasta-viewer-dialog")),
  copy: lazyModule(() => import("./collection-copy-dialog")),
  services: lazyModule(() => import("./selection-service-chooser")),
  taxonomyServices: lazyModule(() => import("./taxonomy-service-chooser")),
  group: lazyModule(
    () => import("@/components/workspace/selection-to-group-dialog"),
  ),
};

export type CollectionDialogKind = keyof typeof dialogs;

export function LazyFastaViewerDialog(props: FastaViewerDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.fasta}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="FASTA"
    >
      {(module) => <module.FastaViewerDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyCollectionCopyDialog(props: CollectionCopyDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.copy}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Copy"
    >
      {(module) => <module.CollectionCopyDialog {...props} />}
    </LazyDialog>
  );
}

export function LazySelectionServiceChooser(
  props: SelectionServiceChooserProps,
) {
  return (
    <LazyDialog
      dialog={dialogs.services}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Services"
    >
      {(module) => <module.SelectionServiceChooser {...props} />}
    </LazyDialog>
  );
}

export function LazyTaxonomyServiceChooser(props: TaxonomyServiceChooserProps) {
  return (
    <LazyDialog
      dialog={dialogs.taxonomyServices}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Services"
    >
      {(module) => <module.TaxonomyServiceChooser {...props} />}
    </LazyDialog>
  );
}

export function LazySelectionToGroupDialog(props: SelectionToGroupDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.group}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Group"
    >
      {(module) => <module.SelectionToGroupDialog {...props} />}
    </LazyDialog>
  );
}

/**
 * Whether a dialog is open with its code still on its way: its tile spins (busy, still enabled)
 * until the dialog mounts or its failure dialog opens.
 */
export function useCollectionDialogPending(
  kind: CollectionDialogKind,
  open: boolean,
): boolean {
  return useDialogModulePending(open ? dialogs[kind] : null);
}

/** Starts a dialog's chunk loading before its first open. A failed load is recorded for the dialog to report. */
export function preloadCollectionDialog(kind: CollectionDialogKind): void {
  void dialogs[kind].preload();
}
