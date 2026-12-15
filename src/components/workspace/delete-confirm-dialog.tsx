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
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

export interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDeleting: boolean;
  pendingDeleteSelection: { name?: string }[];
  nonEmptyFolderPathsInDelete: string[];
  onConfirmDelete: () => void;
  /** Where focus goes when it closes: the rail tile that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
}

export function DeleteConfirmDialog({
  open,
  onOpenChange,
  isDeleting,
  pendingDeleteSelection,
  nonEmptyFolderPathsInDelete,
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

  const requiresAcknowledgment = nonEmptyFolderPathsInDelete.length > 0;
  const canDelete = !requiresAcknowledgment || acknowledgeChecked;

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogTitle>Delete from workspace</AlertDialogTitle>
        <AlertDialogDescription>
          Are you sure you want to delete
          <span className="font-semibold italic"> {deleteTargetLabel}</span>?
          {requiresAcknowledgment && (
            <span className="block font-bold text-destructive">
              {"\n"}This folder is NOT empty.
            </span>
          )}
          {" "}This action cannot be undone.
        </AlertDialogDescription>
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
