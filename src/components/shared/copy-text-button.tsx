"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { writeClipboard } from "@/lib/clipboard";
import { formatPrefixedErrorMessage } from "@/lib/utils";

const copiedMarkMs = 1500;

/**
 * Copies `text` to the clipboard; the icon turns into a check for a moment,
 * and the button's name turns into "Copied" with it, since the check is
 * hidden from a screen reader.
 */
export function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A button that unmounts inside the 1.5 s (a polling page re-renders it) must not set state afterwards.
  useEffect(
    () => () => {
      clearTimeout(resetTimer.current);
    },
    [],
  );

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={copied ? "Copied" : label}
      title={label}
      onClick={() => {
        void writeClipboard(text).then(
          () => {
            setCopied(true);
            clearTimeout(resetTimer.current);
            resetTimer.current = setTimeout(() => {
              setCopied(false);
            }, copiedMarkMs);
          },
          (error: unknown) => {
            toast.error(
              formatPrefixedErrorMessage("Could not copy to the clipboard", error),
            );
          },
        );
      }}
    >
      {copied ? (
        <Check className="text-success" aria-hidden="true" />
      ) : (
        <Copy aria-hidden="true" />
      )}
    </Button>
  );
}
