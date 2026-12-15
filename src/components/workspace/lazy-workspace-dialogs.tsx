"use client";

import dynamic from "next/dynamic";
import { loadOnce } from "@/lib/load-once";

// The Workspace's dialogs load on first open: a static import would put the copy dialog (with its
// folder browser), the download, type, delete, upload and create dialogs in the Workspace route's
// first-load chunk. `WorkspaceDialogs` mounts each one only after its first open and keeps it, so a
// close still plays its exit; the rail tile or toolbar button that opens one preloads its chunk on
// hover and focus. One import per dialog, shared by the preload and the render's load
// (`loadOnce`). A preload that fails is dropped and the render's load tries again; a render's own
// failed load is cached by `React.lazy` and reaches the route's error boundary on every later open.
const loadDialog = {
  copy: loadOnce(() => import("./copy-to-dialog")),
  editType: loadOnce(() => import("./edit-type-dialog")),
  createFolder: loadOnce(() => import("./create-folder-dialog")),
  createWorkspace: loadOnce(() => import("./create-workspace-dialog")),
  upload: loadOnce(() => import("./upload-dialog")),
  downloadOptions: loadOnce(() => import("./download-options-dialog")),
  delete: loadOnce(() => import("./delete-confirm-dialog")),
};

export type WorkspaceDialogKind = keyof typeof loadDialog;

export const LazyCopyToDialog = dynamic(
  () => loadDialog.copy().then((module) => module.CopyToDialog),
  { ssr: false },
);

export const LazyEditTypeDialog = dynamic(
  () => loadDialog.editType().then((module) => module.EditTypeDialog),
  { ssr: false },
);

export const LazyCreateFolderDialog = dynamic(
  () => loadDialog.createFolder().then((module) => module.CreateFolderDialog),
  { ssr: false },
);

export const LazyCreateWorkspaceDialog = dynamic(
  () =>
    loadDialog
      .createWorkspace()
      .then((module) => module.CreateWorkspaceDialog),
  { ssr: false },
);

export const LazyUploadDialog = dynamic(
  () => loadDialog.upload().then((module) => module.UploadDialog),
  { ssr: false },
);

export const LazyDownloadOptionsDialog = dynamic(
  () =>
    loadDialog
      .downloadOptions()
      .then((module) => module.DownloadOptionsDialog),
  { ssr: false },
);

export const LazyDeleteConfirmDialog = dynamic(
  () => loadDialog.delete().then((module) => module.DeleteConfirmDialog),
  { ssr: false },
);

/** Starts a dialog's chunk loading before its first open. A failed load is left to the render, which reports it. */
export function preloadWorkspaceDialog(kind: WorkspaceDialogKind): void {
  loadDialog[kind]().catch(() => undefined);
}
