"use client";

import { useEffect, type ReactNode, type RefObject } from "react";
import { AlertCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import {
  useLazyModuleLoad,
  type LazyModule,
} from "@/lib/lazy-module";
import { formatUserFacingErrorMessage } from "@/lib/utils";

interface LazyDialogProps<Module> {
  /** The dialog's code (`lazyModule`). */
  dialog: LazyModule<Module>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes when the failure dialog closes; the dialog itself takes it from its props. */
  finalFocus?: RefObject<HTMLElement | null>;
  /** The control's name, for the failure dialog: "Delete could not be opened". */
  name: string;
  /** Said after the reason when the load fails: "Nothing was deleted." */
  note?: string;
  /** Draws the dialog from its loaded module. */
  children: (module: Module) => ReactNode;
}

/**
 * A dialog whose code loads on its first open, drawn without Suspense: React holds a Suspense
 * fallback for at least 300 ms once shown, so a `next/dynamic` dialog paints that long after its
 * code is in. Mounted on the first open and kept, so a close plays its exit. Every open starts the
 * load again if it failed; until the code is in nothing shows (the control that opened it spins,
 * `useDialogModulePending`), and a failed load opens a small dialog in its place with the reason
 * and a Retry, so the page and its selection stay.
 */
export function LazyDialog<Module>({
  dialog,
  open,
  onOpenChange,
  finalFocus,
  name,
  note,
  children,
}: LazyDialogProps<Module>) {
  const load = useLazyModuleLoad(dialog);
  useEffect(() => {
    if (open) void dialog.preload();
  }, [dialog, open]);

  if (load?.module) return children(load.module);
  if (load?.error === undefined) return null;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent size="sm" finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <AlertCircle className="text-destructive" />
          </AlertDialogMedia>
          <AlertDialogTitle>{name} could not be opened</AlertDialogTitle>
          <AlertDialogDescription>
            {formatUserFacingErrorMessage(
              load.error,
              `The ${name} dialog did not load.`,
            )}
            {note === undefined ? null : ` ${note}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <QueryRetryButton
            retrying={load.retrying}
            onRetry={() => {
              void dialog.preload();
            }}
          />
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Whether a dialog is open and its code is still on its way: `dialog` is the open dialog's module,
 * `null` while none is open. The control that opened it spins (busy, still enabled) until the
 * commit that mounts the dialog, or opens its failure dialog.
 */
export function useDialogModulePending(
  dialog: LazyModule<unknown> | null,
): boolean {
  const load = useLazyModuleLoad(dialog);
  return load !== null && load.module === null && load.error === undefined;
}
