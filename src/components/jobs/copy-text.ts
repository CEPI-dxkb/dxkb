import { toast } from "sonner";

/** Copies `text` to the clipboard and says how it went: "<label> copied to clipboard", or that the copy failed. */
export function copyText(label: string, text: string): void {
  void navigator.clipboard.writeText(text).then(
    () => toast.success(`${label} copied to clipboard`),
    () => toast.error("Could not copy to the clipboard"),
  );
}
