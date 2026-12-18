"use client";

import { CircleAlert, Copy, ListFilter } from "lucide-react";
import type { ReactNode } from "react";
import { errorStatusText } from "@/components/errors/error-status-line";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

interface CollectionErrorCalloutProps {
  title: string;
  message: string;
  /** Read for the data service's own status and reference. */
  error: unknown;
  /** A failure is red with a Retry; a notice (a refusal the user can act on) uses the notice color and no Retry. */
  tone: "failure" | "notice";
  badge?: ReactNode;
  /** The suggestions under the message: a `ScopeNarrowingChooser`. */
  chooser?: ReactNode;
  /** The footer's trailing end: a Retry, or the chooser's key hints. */
  actions?: ReactNode;
  busy?: boolean;
}

/** A collection's read error as a card over the table's ghost rows, ending with the data service's own HTTP status and Reference id. */
export function CollectionErrorCallout({
  title,
  message,
  error,
  tone,
  badge,
  chooser,
  actions,
  busy = false,
}: CollectionErrorCalloutProps) {
  const status = errorStatusText(error);
  const Icon = tone === "notice" ? ListFilter : CircleAlert;
  return (
    <section
      role="alert"
      aria-busy={busy || undefined}
      className={cn(
        "group/callout overflow-hidden rounded-xl bg-card whitespace-normal shadow-lg ring-1 ring-foreground/10",
        chooser ? "max-w-4xl" : "max-w-xl",
      )}
    >
      <div className="flex flex-col gap-1.5 px-5 pt-4 pb-3.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <Icon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              tone === "notice" ? "text-notice" : "text-destructive",
            )}
          />
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {badge}
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">{message}</p>
      </div>
      {chooser}
      {status || actions ? (
        <div
          className={cn(
            "flex min-h-10 items-center justify-between gap-3 py-1.5 pr-3 pl-5",
            !chooser && "border-t border-border",
          )}
        >
          <div className="flex min-w-0 items-center gap-1">
            {status ? (
              <>
                <p className="truncate font-mono text-2xs text-muted-foreground">
                  {status}
                </p>
                <Button
                  variant="ghost-row"
                  size="icon-xs"
                  aria-label="Copy the status and reference"
                  title="Copy the status and reference"
                  onClick={() => {
                    copyText("Status and reference", status);
                  }}
                >
                  <Copy aria-hidden="true" />
                </Button>
              </>
            ) : null}
          </div>
          {actions}
        </div>
      ) : null}
    </section>
  );
}
