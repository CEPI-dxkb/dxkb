"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatPrefixedErrorMessage } from "@/lib/utils";

const copiedMarkMs = 1500;

/**
 * `navigator.clipboard` is undefined outside a secure context (plain http, some
 * embedded browsers), where `writeText` would throw before returning a promise;
 * here that is a rejection like any other refusal.
 */
async function writeToClipboard(text: string): Promise<void> {
  // Typed as always present; outside a secure context it is not.
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (clipboard === undefined) {
    throw new Error("The clipboard is not available on this page");
  }
  await clipboard.writeText(text);
}

/**
 * Copies `text` to the clipboard; the icon turns into a check for a moment,
 * and the button's name turns into "Copied" with it, since the check is
 * hidden from a screen reader.
 */
export function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A button that unmounts inside the 1.5 s (the run page re-renders on every poll) must not set state afterwards.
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
        void writeToClipboard(text).then(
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
