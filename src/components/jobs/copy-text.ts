import { toast } from "sonner";

/**
 * Copies `text` to the clipboard and says how it went: "<label> copied to clipboard", or that the copy failed.
 * The write starts inside a promise executor, so a synchronous throw (no `navigator.clipboard` outside a secure
 * context) reaches the failure toast like a rejected write does, and the write still runs in the click's task.
 */
export function copyText(label: string, text: string): void {
  void new Promise<void>((resolve) => {
    resolve(navigator.clipboard.writeText(text));
  }).then(
    () => toast.success(`${label} copied to clipboard`),
    () => toast.error("Could not copy to the clipboard"),
  );
}
