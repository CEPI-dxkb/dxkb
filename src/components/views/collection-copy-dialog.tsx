"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatInteger } from "@/lib/number-format";
import { formatUserFacingErrorMessage } from "@/lib/utils";

export type CopyColumnMode = "all" | "visible";

export interface CollectionCopyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  selectedCount: number;
  onCopy: (
    columnMode: CopyColumnMode,
    includeHeaders: boolean,
  ) => Promise<void>;
  /**
   * The control that opened the dialog, which takes focus back when it closes.
   * The dialog has no `DialogTrigger`, so it otherwise returns focus to whatever
   * was focused as it opened: the body, when the opening button was disabled
   * while its action loaded.
   */
  finalFocus?: RefObject<HTMLElement | null>;
}

const copyChoices = [
  {
    label: "All Columns (with headers)",
    columnMode: "all",
    includeHeaders: true,
  },
  {
    label: "All Columns (without headers)",
    columnMode: "all",
    includeHeaders: false,
  },
  {
    label: "Selected Columns (with headers)",
    columnMode: "visible",
    includeHeaders: true,
  },
  {
    label: "Selected Columns (without headers)",
    columnMode: "visible",
    includeHeaders: false,
  },
] as const;

export function CollectionCopyDialog({
  open,
  onOpenChange,
  label,
  selectedCount,
  onCopy,
  finalFocus,
}: CollectionCopyDialogProps) {
  const [copyingChoice, setCopyingChoice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(open);
  /**
   * Identifies the current dialog session so a copy that resolves after close
   * cannot affect a later session.
   */
  const sessionRef = useRef(0);
  useEffect(() => {
    sessionRef.current += 1;
  }, [open]);

  if (lastOpen !== open) {
    setLastOpen(open);
    setCopyingChoice(null);
    setError(null);
  }

  const handleCopy = async (choice: (typeof copyChoices)[number]) => {
    const session = sessionRef.current;
    setCopyingChoice(choice.label);
    setError(null);
    try {
      await onCopy(choice.columnMode, choice.includeHeaders);
      if (session === sessionRef.current) onOpenChange(false);
    } catch (copyError) {
      if (session === sessionRef.current) {
        setError(
          formatUserFacingErrorMessage(
            copyError,
            `Unable to copy selected ${label.toLowerCase()}`,
          ),
        );
      }
    }
    if (session === sessionRef.current) setCopyingChoice(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>
            Copy selected {label} ({formatInteger(selectedCount)})
          </DialogTitle>
          <DialogDescription>
            Copy the selected rows as tab-separated values. Selected Columns
            means columns currently visible in the table.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {copyChoices.map((choice) => (
            <Button
              key={choice.label}
              variant="outline"
              disabled={copyingChoice !== null}
              onClick={() => void handleCopy(choice)}
            >
              {copyingChoice === choice.label ? "Copying..." : choice.label}
            </Button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
