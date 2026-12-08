import { toast } from "sonner";

import { formatPrefixedErrorMessage } from "@/lib/utils";

/**
 * Copies `text` to the clipboard and says how it went: "<label> copied to clipboard", or that the copy failed with the browser's own reason ("Could not copy to the clipboard: Write permission denied.").
 * The write starts inside a promise executor, so a synchronous throw (no `navigator.clipboard` outside a secure
 * context) reaches the failure toast like a rejected write does, and the write still runs in the click's task.
 */
export function copyText(label: string, text: string): void {
  void new Promise<void>((resolve) => {
    // Missing outside a secure context; saying so beats the engine's "reading 'writeText' of undefined".
    const clipboard = (navigator as Partial<Navigator>).clipboard;
    if (!clipboard) {
      throw new Error("the page has no clipboard access (it needs a secure connection)");
    }
    resolve(clipboard.writeText(text));
  }).then(
    () => toast.success(`${label} copied to clipboard`),
    (error: unknown) => {
      toast.error(
        formatPrefixedErrorMessage("Could not copy to the clipboard", error),
      );
    },
  );
}
