import type { ReactNode } from "react";
import { ErrorStatusLine } from "@/components/errors/error-status-line";
import { cn } from "@/lib/utils";

interface CollectionErrorPanelProps {
  title: string;
  message: string;
  /** Read for the data service's own status and reference. */
  error: unknown;
  /** A failure is red; a notice (a refusal the user can act on) keeps the text color. */
  tone?: "failure" | "notice";
  busy?: boolean;
  children?: ReactNode;
}

/** A collection's read failure as plain text and actions, with no box of its own, so it can fill the table body or sit in the card's strip. */
export function CollectionErrorPanel({
  title,
  message,
  error,
  tone = "failure",
  busy = false,
  children,
}: CollectionErrorPanelProps) {
  return (
    <div
      role="alert"
      aria-busy={busy || undefined}
      className={cn(
        "flex max-w-3xl flex-col items-start gap-1 p-3 text-sm whitespace-normal",
        tone === "failure" && "text-destructive",
      )}
    >
      <p className="font-medium">{title}</p>
      <p className="leading-relaxed">{message}</p>
      <ErrorStatusLine error={error} />
      {children}
    </div>
  );
}
