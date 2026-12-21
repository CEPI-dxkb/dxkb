"use client";

import { LazyDialog, useDialogModulePending } from "@/components/shared/lazy-dialog";
import { lazyModule } from "@/lib/lazy-module";
import type { CopyToDialogProps } from "./copy-to-dialog";
import type { CreateNamedDialogProps } from "./create-named-dialog";
import type { DeleteConfirmDialogProps } from "./delete-confirm-dialog";
import type { DownloadOptionsDialogProps } from "./download-options-dialog";
import type { EditTypeDialogProps } from "./edit-type-dialog";
import type { ShareDialogProps } from "./share-dialog";
import type { UploadDialogProps } from "./upload-dialog";

// The Workspace's dialogs load on first open: a static import would put them in the route's
// first-load chunk. `WorkspaceDialogs` keeps each mounted after its first open, so a close still plays its exit.
const createNamedDialog = lazyModule(() => import("./create-named-dialog"));

const dialogs = {
  copy: lazyModule(() => import("./copy-to-dialog")),
  editType: lazyModule(() => import("./edit-type-dialog")),
  share: lazyModule(() => import("./share-dialog")),
  createFolder: createNamedDialog,
  createWorkspace: createNamedDialog,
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

export function LazyShareDialog(props: ShareDialogProps) {
  return (
    <LazyDialog
      dialog={dialogs.share}
      open={props.open}
      onOpenChange={props.onOpenChange}
      finalFocus={props.finalFocus}
      name="Share"
      note="Sharing was not changed."
    >
      {(module) => <module.ShareDialog {...props} />}
    </LazyDialog>
  );
}

export function LazyCreateNamedDialog(props: CreateNamedDialogProps) {
  return (
    <LazyDialog
      dialog={createNamedDialog}
      open={props.open}
      onOpenChange={props.onOpenChange}
      name={`New ${props.noun.toLowerCase()}`}
    >
      {(module) => <module.CreateNamedDialog {...props} />}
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
