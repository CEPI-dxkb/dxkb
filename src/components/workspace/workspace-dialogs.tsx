"use client";

import type { RefObject } from "react";
import { useWorkspaceDialog } from "@/contexts/workspace-dialog-context";
import { useDeleteFolderCheck } from "@/hooks/services/workspace/use-delete-folder-check";
import type { WorkspaceDialogBusy } from "@/hooks/services/workspace/use-workspace-dialog-handlers";
import type { WorkspaceActionId } from "./workspace-action-bar";
import {
  LazyCopyToDialog,
  LazyCreateNamedDialog,
  LazyDeleteConfirmDialog,
  LazyDownloadOptionsDialog,
  LazyEditTypeDialog,
  LazyShareDialog,
  LazyUploadDialog,
  preloadWorkspaceDialog,
  type WorkspaceDialogKind,
} from "./lazy-workspace-dialogs";

type TileRef = RefObject<HTMLButtonElement | null>;

/** The rail tiles that open a dialog: each dialog hands focus back to the tile that opened it. */
export interface WorkspaceDialogTiles {
  download: TileRef;
  copy: TileRef;
  move: TileRef;
  editType: TileRef;
  share: TileRef;
  delete: TileRef;
}

// The dialog each rail tile opens (Download opens one only for a folder or several items).
const tileDialogs: Partial<Record<WorkspaceActionId, WorkspaceDialogKind>> = {
  download: "downloadOptions",
  copy: "copy",
  move: "copy",
  editType: "editType",
  share: "share",
  delete: "delete",
};

/** Starts loading the dialog a rail tile opens, if it opens one: called on the tile's hover and focus. */
export function preloadTileDialog(actionId: WorkspaceActionId): void {
  const kind = tileDialogs[actionId];
  if (kind) preloadWorkspaceDialog(kind);
}

interface WorkspaceDialogsProps {
  currentUserWorkspaceRoot: string;
  currentDirectoryPath: string;
  dialogBusy: WorkspaceDialogBusy;
  onConfirmDelete: () => Promise<void>;
  onCopyConfirm: (destPath: string) => Promise<void>;
  onCreateFolder: (name: string) => Promise<void>;
  onCreateWorkspace: (name: string) => Promise<void>;
  onEditTypeConfirm: (newType: string) => void;
  onRefetch: () => void;
  tileRefs: WorkspaceDialogTiles;
}

/**
 * The Workspace's dialogs, each mounted on its first open (`lazy-workspace-dialogs.tsx`) and kept
 * with what it last showed, so a close plays its exit without its text changing. The toolbar's
 * dialogs hand focus back to whatever opened them.
 */
export function WorkspaceDialogs({
  currentUserWorkspaceRoot,
  currentDirectoryPath,
  dialogBusy,
  onConfirmDelete,
  onCopyConfirm,
  onCreateFolder,
  onCreateWorkspace,
  onEditTypeConfirm,
  onRefetch,
  tileRefs,
}: WorkspaceDialogsProps) {
  const {
    state: { activeDialog, opened },
    dispatch,
  } = useWorkspaceDialog();
  const activeType = activeDialog?.type;
  // The folder check starts with the dialog's open, while its code may still be loading.
  const deleteFolderCheck = useDeleteFolderCheck(
    opened.delete?.items ?? [],
    activeType === "delete" && !dialogBusy.delete,
  );

  const closeDialog = (type: NonNullable<typeof activeDialog>["type"]) => (open: boolean) => {
    if (!open) dispatch({ type: "CLOSE", only: type });
  };

  return (
    <>
      {opened.copy && (
        <LazyCopyToDialog
          open={activeType === "copy"}
          onOpenChange={closeDialog("copy")}
          sourceItems={opened.copy.items}
          currentUserWorkspaceRoot={currentUserWorkspaceRoot}
          onConfirm={onCopyConfirm}
          isCopying={dialogBusy.copy}
          mode={opened.copy.mode}
          finalFocus={
            opened.copy.mode === "move" ? tileRefs.move : tileRefs.copy
          }
        />
      )}
      {opened.editType && (
        <LazyEditTypeDialog
          open={activeType === "editType"}
          onOpenChange={closeDialog("editType")}
          item={opened.editType.item}
          onConfirm={onEditTypeConfirm}
          isUpdating={dialogBusy.editType}
          finalFocus={tileRefs.editType}
        />
      )}
      {opened.share && (
        <LazyShareDialog
          open={activeType === "share"}
          onOpenChange={closeDialog("share")}
          item={opened.share.item}
          finalFocus={tileRefs.share}
        />
      )}
      {opened.createFolder && (
        <LazyCreateNamedDialog
          noun="Folder"
          open={activeType === "createFolder"}
          onOpenChange={closeDialog("createFolder")}
          onCreate={onCreateFolder}
          isCreating={dialogBusy.createFolder}
        />
      )}
      {opened.createWorkspace && (
        <LazyCreateNamedDialog
          noun="Workspace"
          open={activeType === "createWorkspace"}
          onOpenChange={closeDialog("createWorkspace")}
          onCreate={onCreateWorkspace}
          isCreating={dialogBusy.createWorkspace}
        />
      )}
      {opened.upload && (
        <LazyUploadDialog
          open={activeType === "upload"}
          onOpenChange={closeDialog("upload")}
          targetPath={currentDirectoryPath}
          initialFiles={opened.upload.files}
          onUploadComplete={() => {
            onRefetch();
            dispatch({ type: "CLOSE", only: "upload" });
          }}
        />
      )}
      {opened.downloadOptions && (
        <LazyDownloadOptionsDialog
          open={activeType === "downloadOptions"}
          onOpenChange={closeDialog("downloadOptions")}
          paths={opened.downloadOptions.paths}
          defaultArchiveName={opened.downloadOptions.defaultName}
          finalFocus={tileRefs.download}
        />
      )}
      {opened.delete && (
        <LazyDeleteConfirmDialog
          open={activeType === "delete"}
          onOpenChange={closeDialog("delete")}
          isDeleting={dialogBusy.delete}
          pendingDeleteSelection={opened.delete.items}
          folderCheck={deleteFolderCheck}
          onConfirmDelete={() => {
            void onConfirmDelete();
          }}
          finalFocus={tileRefs.delete}
        />
      )}
    </>
  );
}
