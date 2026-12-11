"use client";

import type { RefObject } from "react";
import { Skull } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getOutputFile } from "@/lib/jobs/formatting";
import { formatInteger } from "@/lib/number-format";
import type { JobListItem } from "@/types/workspace";

interface KillJobsDialogProps {
  /** The jobs Kill was pressed on, kept while the dialog closes so its text does not change. */
  jobs: JobListItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Kill was pressed; the owner sends the kill requests and closes the dialog. */
  onConfirm: () => void;
  /** Where focus goes when it closes: the Kill tile that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
}

function killTitle(jobs: JobListItem[]): string {
  return jobs.length === 1
    ? "Kill this job?"
    : `Kill ${formatInteger(jobs.length)} jobs?`;
}

function killDescription(jobs: JobListItem[]): string {
  if (jobs.length !== 1) {
    return `These ${formatInteger(jobs.length)} jobs will stop and cannot be resumed.`;
  }
  const job = jobs[0];
  const name = getOutputFile(job) || `Job ${job.id}`;
  return `${name} will stop and cannot be resumed.`;
}

/** Asks before Kill stops the selected jobs: a kill cannot be undone. */
export function KillJobsDialog({
  jobs,
  open,
  onOpenChange,
  onConfirm,
  finalFocus,
}: KillJobsDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
      }}
    >
      <AlertDialogContent size="sm" finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <Skull className="text-destructive" />
          </AlertDialogMedia>
          <AlertDialogTitle>{killTitle(jobs)}</AlertDialogTitle>
          <AlertDialogDescription>{killDescription(jobs)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Kill
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
