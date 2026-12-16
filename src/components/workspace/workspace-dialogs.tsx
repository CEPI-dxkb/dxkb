"use client";

import type { RefObject } from "react";
import { useWorkspaceDialog } from "@/contexts/workspace-dialog-context";
import { useDeleteFolderCheck } from "@/hooks/services/workspace/use-delete-folder-check";
import type { WorkspaceActionId } from "./workspace-action-bar";
import {
  LazyCopyToDialog,
  LazyCreateFolderDialog,
  LazyCreateWorkspaceDialog,
  LazyDeleteConfirmDialog,
  LazyDownloadOptionsDialog,
  LazyEditTypeDialog,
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
  delete: TileRef;
}

// The dialog each rail tile opens (Download opens one only for a folder or several items).
const tileDialogs: Partial<Record<WorkspaceActionId, WorkspaceDialogKind>> = {
  download: "downloadOptions",
  copy: "copy",
  move: "copy",
  editType: "editType",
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
  isDialogLoading: boolean;
  onConfirmDelete: () => Promise<void>;
  onCopyConfirm: (destPath: string) => Promise<void>;
  onCreateFolder: (name: string) => Promise<void>;
  onCreateWorkspace: (name: string) => Promise<void>;
  onEditTypeConfirm: (newType: string) => Promise<void>;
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
  isDialogLoading,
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
    activeType === "delete" && !isDialogLoading,
  );

  const closeDialog = (open: boolean) => {
    if (!open) dispatch({ type: "CLOSE" });
  };

  return (
    <>
      {opened.copy && (
        <LazyCopyToDialog
          open={activeType === "copy"}
          onOpenChange={closeDialog}
          sourceItems={opened.copy.items}
          currentUserWorkspaceRoot={currentUserWorkspaceRoot}
          onConfirm={onCopyConfirm}
          isCopying={activeType === "copy" && isDialogLoading}
          mode={opened.copy.mode}
          finalFocus={
            opened.copy.mode === "move" ? tileRefs.move : tileRefs.copy
          }
        />
      )}
      {opened.editType && (
        <LazyEditTypeDialog
          open={activeType === "editType"}
          onOpenChange={closeDialog}
          item={opened.editType.item}
          onConfirm={onEditTypeConfirm}
          isUpdating={activeType === "editType" && isDialogLoading}
          finalFocus={tileRefs.editType}
        />
      )}
      {opened.createFolder && (
        <LazyCreateFolderDialog
          open={activeType === "createFolder"}
          onOpenChange={closeDialog}
          onCreateFolder={onCreateFolder}
          isCreating={activeType === "createFolder" && isDialogLoading}
        />
      )}
      {opened.createWorkspace && (
        <LazyCreateWorkspaceDialog
          open={activeType === "createWorkspace"}
          onOpenChange={closeDialog}
          onCreateWorkspace={onCreateWorkspace}
          isCreating={activeType === "createWorkspace" && isDialogLoading}
        />
      )}
      {opened.upload && (
        <LazyUploadDialog
          open={activeType === "upload"}
          onOpenChange={closeDialog}
          targetPath={currentDirectoryPath}
          initialFiles={opened.upload.files}
          onUploadComplete={() => {
            onRefetch();
            dispatch({ type: "CLOSE" });
          }}
        />
      )}
      {opened.downloadOptions && (
        <LazyDownloadOptionsDialog
          open={activeType === "downloadOptions"}
          onOpenChange={closeDialog}
          paths={opened.downloadOptions.paths}
          defaultArchiveName={opened.downloadOptions.defaultName}
          finalFocus={tileRefs.download}
        />
      )}
      {opened.delete && (
        <LazyDeleteConfirmDialog
          open={activeType === "delete"}
          onOpenChange={closeDialog}
          isDeleting={activeType === "delete" && isDialogLoading}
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
