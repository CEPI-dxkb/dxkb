"use client";

import dynamic from "next/dynamic";
import { loadOnce } from "@/lib/load-once";

// The collection dialogs load on first open: a static import would put the FASTA
// viewer, the services choosers, the copy dialog and the group dialog in every
// collection route's first-load chunk. Each caller mounts its dialog only after
// its first open and preloads the chunk on its tile's hover, focus and press.
// One import per dialog, shared by the preload and the render's load
// (`loadOnce`). A preload that fails is dropped and the render's load tries
// again; a render's own failed load is cached by `React.lazy` and reaches the
// route's error boundary on every later open.
const loadDialog = {
  fasta: loadOnce(() => import("./fasta-viewer-dialog")),
  copy: loadOnce(() => import("./collection-copy-dialog")),
  services: loadOnce(() => import("./selection-service-chooser")),
  taxonomyServices: loadOnce(() => import("./taxonomy-service-chooser")),
  group: loadOnce(
    () => import("@/components/workspace/selection-to-group-dialog"),
  ),
};

export type CollectionDialogKind = keyof typeof loadDialog;

export const LazyFastaViewerDialog = dynamic(
  () => loadDialog.fasta().then((module) => module.FastaViewerDialog),
  { ssr: false },
);

export const LazyCollectionCopyDialog = dynamic(
  () => loadDialog.copy().then((module) => module.CollectionCopyDialog),
  { ssr: false },
);

export const LazySelectionServiceChooser = dynamic(
  () => loadDialog.services().then((module) => module.SelectionServiceChooser),
  { ssr: false },
);

export const LazyTaxonomyServiceChooser = dynamic(
  () =>
    loadDialog
      .taxonomyServices()
      .then((module) => module.TaxonomyServiceChooser),
  { ssr: false },
);

export const LazySelectionToGroupDialog = dynamic(
  () => loadDialog.group().then((module) => module.SelectionToGroupDialog),
  { ssr: false },
);

/** Starts a dialog's chunk loading before its first open. A failed load is left to the render, which reports it. */
export function preloadCollectionDialog(kind: CollectionDialogKind): void {
  loadDialog[kind]().catch(() => undefined);
}
