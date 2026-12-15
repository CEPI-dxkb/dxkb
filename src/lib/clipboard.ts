import { toast } from "sonner";

import { formatPrefixedErrorMessage } from "@/lib/utils";

/**
 * Writes `text` to the clipboard; rejects with the browser's own reason, or, outside a secure
 * context (no `navigator.clipboard`), with "the page has no clipboard access (it needs a secure
 * connection)" rather than the engine's "reading 'writeText' of undefined". The write starts inside
 * a promise executor, so that synchronous throw rejects like a refused write does, and the write
 * still runs in the click's task, while its user activation applies.
 */
export function writeClipboard(text: string): Promise<void> {
  return new Promise<void>((resolve) => {
    const clipboard = (navigator as Partial<Navigator>).clipboard;
    if (!clipboard) {
      throw new Error("the page has no clipboard access (it needs a secure connection)");
    }
    resolve(clipboard.writeText(text));
  });
}

/**
 * Copies `text` to the clipboard (`writeClipboard`) and says how it went: "<label> copied to clipboard", or that the
 * copy failed with the browser's own reason ("Could not copy to the clipboard: Write permission denied.").
 */
export function copyText(label: string, text: string): void {
  void writeClipboard(text).then(
    () => toast.success(`${label} copied to clipboard`),
    (error: unknown) => {
      toast.error(
        formatPrefixedErrorMessage("Could not copy to the clipboard", error),
      );
    },
  );
}
