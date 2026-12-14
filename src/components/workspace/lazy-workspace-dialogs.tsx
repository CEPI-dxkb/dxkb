"use client";

import { LazyDialog, useDialogModulePending } from "@/components/shared/lazy-dialog";
import { lazyModule } from "@/lib/lazy-module";
import type { CopyToDialogProps } from "./copy-to-dialog";
import type { CreateFolderDialogProps } from "./create-folder-dialog";
import type { CreateWorkspaceDialogProps } from "./create-workspace-dialog";
import type { DeleteConfirmDialogProps } from "./delete-confirm-dialog";
import type { DownloadOptionsDialogProps } from "./download-options-dialog";
import type { EditTypeDialogProps } from "./edit-type-dialog";
import type { UploadDialogProps } from "./upload-dialog";

// The Workspace's dialogs load on first open: a static import would put the copy dialog (with its
// folder browser), the download, type, delete, upload and create dialogs in the Workspace route's
// first-load chunk. `WorkspaceDialogs` mounts each one only after its first open and keeps it, so a
// close still plays its exit; the rail tile or toolbar button that opens one preloads its chunk on
// hover and focus. Drawn without Suspense (`LazyDialog`), so a dialog paints in the commit its
// code lands in, and a failed load opens a failure dialog with a Retry rather than reaching the
// route's error boundary.
const dialogs = {
  copy: lazyModule(() => import("./copy-to-dialog")),
  editType: lazyModule(() => import("./edit-type-dialog")),
  createFolder: lazyModule(() => import("./create-folder-dialog")),
  createWorkspace: lazyModule(() => import("./create-workspace-dialog")),
  upload: lazyModule(() => import("./upload-dialog")),
  downloadOptions: lazyModule(() => import("./download-options-dialog")),
  delete: lazyModule(() => import("./delete-confirm-dialog")),
};

export type WorkspaceDialogKind = keyof typeof dialogs;

export function LazyCopyToDialog(props: CopyToDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.copy}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name={props.mode === "move" ? "Move" : "Copy"}
    >
      {(module) => <module.CopyToDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyEditTypeDialog(props: EditTypeDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.editType}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Edit type"
    >
      {(module) => <module.EditTypeDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyCreateFolderDialog(props: CreateFolderDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.createFolder}
      open={props.open}
      onOpenChange={props.onOpenChange}
      name="New folder"
    >
      {(module) => <module.CreateFolderDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyCreateWorkspaceDialog(props: CreateWorkspaceDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.createWorkspace}
      open={props.open}
      onOpenChange={props.onOpenChange}
      name="New workspace"
    >
      {(module) => <module.CreateWorkspaceDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyUploadDialog(props: UploadDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.upload}
      open={props.open}
      onOpenChange={props.onOpenChange}
      name="Upload"
    >
      {(module) => <module.UploadDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyDownloadOptionsDialog(props: DownloadOptionsDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.downloadOptions}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Download"
    >
      {(module) => <module.DownloadOptionsDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyDeleteConfirmDialog(props: DeleteConfirmDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.delete}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Delete"
      note="Nothing was deleted."
    >
      {(module) => <module.DeleteConfirmDialog {...props} />}
    </LazyDialog>
  );
}

/**
 * Whether the open dialog's code is still on its way (`kind` is the open dialog, `undefined` while
 * none is): the control that opened it spins until the dialog mounts or its failure dialog opens.
 */
export function useWorkspaceDialogPending(
  kind: WorkspaceDialogKind | undefined,
): boolean {
  return useDialogModulePending(kind === undefined ? null : dialogs[kind]);
}

/** Starts a dialog's chunk loading before its first open. A failed load is recorded for the dialog to report. */
export function preloadWorkspaceDialog(kind: WorkspaceDialogKind): void {
  void dialogs[kind].preload();
}
