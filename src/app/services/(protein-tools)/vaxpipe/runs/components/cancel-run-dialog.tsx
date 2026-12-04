"use client";

import { useState } from "react";
import { CircleStop } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCancelVaxpipeRun } from "@/hooks/services/vaxpipe/use-cancel-vaxpipe-run";

interface CancelRunDialogProps {
  runId: string;
  /**
   * Called when the viewer opens the confirmation. From then on a read can
   * show the run stopped at any moment (a poll, or the cancel itself) and
   * unmount this dialog and its button under focus, whether or not the
   * cancel request has answered yet.
   */
  onOpen: () => void;
  /**
   * Called when the viewer closes the confirmation without confirming (Keep
   * running, Escape, a click outside): no cancel was sent, so whatever
   * `onOpen` set up for one is no longer wanted.
   */
  onDismiss: () => void;
}

/**
 * The header's "Cancel run" button and its confirmation. The hook reports the
 * outcome in a toast (GoWe's own words on failure) and invalidates the run, so
 * the page reads the new state at once with that one request; the dialog
 * closes either way.
 */
export function CancelRunDialog({
  runId,
  onOpen,
  onDismiss,
}: CancelRunDialogProps) {
  const [open, setOpen] = useState(false);
  const cancel = useCancelVaxpipeRun(runId);

  return (
    <>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={() => {
          setOpen(true);
          onOpen();
        }}
      >
        <CircleStop data-icon="inline-start" aria-hidden="true" />
        Cancel run
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          // Stays open while the request is in flight.
          if (cancel.isPending) return;
          setOpen(next);
          if (!next) onDismiss();
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel run</AlertDialogTitle>
            <AlertDialogDescription>
              Cancel this run? Running steps stop and cannot be resumed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancel.isPending}>
              Keep running
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={cancel.isPending}
              aria-busy={cancel.isPending || undefined}
              onClick={() => {
                cancel.mutate(undefined, {
                  onSettled: () => {
                    setOpen(false);
                  },
                });
              }}
            >
              {cancel.isPending && <Spinner className="size-3.5" />}
              Cancel run
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
