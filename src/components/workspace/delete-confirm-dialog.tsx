"use client";

import { useState, type RefObject } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import type { DeleteFolderCheck } from "@/hooks/services/workspace/use-delete-folder-check";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";

export interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDeleting: boolean;
  pendingDeleteSelection: { name?: string }[];
  /** Whether the selected folders hold anything: Delete waits for it, and a failure needs the acknowledgment. */
  folderCheck: DeleteFolderCheck;
  onConfirmDelete: () => void;
  /** Where focus goes when it closes: the rail tile that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
}

export function DeleteConfirmDialog({
  open,
  onOpenChange,
  isDeleting,
  pendingDeleteSelection,
  folderCheck,
  onConfirmDelete,
  finalFocus,
}: DeleteConfirmDialogProps) {
  const [acknowledgeChecked, setAcknowledgeChecked] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) setAcknowledgeChecked(false);
    onOpenChange(nextOpen);
  }

  const deleteTargetLabel =
    pendingDeleteSelection.length === 0
      ? "item"
      : pendingDeleteSelection.length === 1
        ? pendingDeleteSelection[0]?.name ?? "item"
        : `${String(pendingDeleteSelection.length)} items`;

  const folderSubject =
    pendingDeleteSelection.length === 1
      ? `${deleteTargetLabel} is`
      : "the selected folders are";
  const checking = !folderCheck.settled && folderCheck.status !== "unknown";
  const requiresAcknowledgment =
    folderCheck.status === "nonEmpty" || folderCheck.status === "unknown";
  const canDelete =
    folderCheck.settled && (!requiresAcknowledgment || acknowledgeChecked);

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogTitle>Delete from workspace</AlertDialogTitle>
        <AlertDialogDescription>
          Are you sure you want to delete
          <span className="font-semibold italic"> {deleteTargetLabel}</span>?
          {folderCheck.status === "nonEmpty" && (
            <span className="block font-bold text-destructive">
              {"\n"}This folder is NOT empty.
            </span>
          )}
          {" "}This action cannot be undone.
        </AlertDialogDescription>
        {checking && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-3.5 shrink-0" />
            Checking whether {folderSubject} empty…
          </p>
        )}
        {folderCheck.status === "unknown" && (
          <Alert variant="destructive" size="sm">
            <AlertTitle>Couldn&apos;t check whether {folderSubject} empty</AlertTitle>
            <AlertDescription>
              <p>
                {workspaceErrorMessage(
                  folderCheck.error,
                  "The workspace service returned an error.",
                )}
              </p>
              <QueryRetryButton
                variant="outline-foreground"
                retrying={folderCheck.retrying}
                onRetry={folderCheck.retry}
              />
            </AlertDescription>
          </Alert>
        )}
        {requiresAcknowledgment && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="delete-acknowledge"
              checked={acknowledgeChecked}
              onCheckedChange={(checked) =>
                { setAcknowledgeChecked(checked); }
              }
              disabled={isDeleting}
            />
            <Label
              htmlFor="delete-acknowledge"
              variant="option"
              leading="normal"
              className="cursor-pointer"
            >
              I acknowledge this action is NOT reversible
            </Label>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => { onConfirmDelete(); }}
            disabled={isDeleting || !canDelete}
          >
            {isDeleting ? (
              <>
                <Spinner className="mr-2 size-3.5 shrink-0" />
                Deleting…
              </>
            ) : (
              "Delete"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
