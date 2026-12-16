import { toast } from "sonner";

import { formatPrefixedErrorMessage } from "@/lib/utils";

/**
 * Writes `text` to the clipboard, rejecting with the browser's own reason or, without
 * `navigator.clipboard` (insecure context), a readable message. The write starts in a promise
 * executor, so the missing-clipboard throw rejects like a refused write and the write still runs
 * in the click's task, under user activation.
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
