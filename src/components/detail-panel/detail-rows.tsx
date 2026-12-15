"use client";

import type { ReactNode } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

/**
 * A details panel's label/value rows, one primitive for every section so their
 * rhythm cannot drift apart: each row is 24px (`leading-5 py-0.5`) with a 2px
 * gap, a 26px pitch. Labels sit in one 6.5rem column from an `@2xs` container
 * (beside their values; stacked above them below it) that starts after a 26px
 * gutter, so a row marker fits without moving the label. `pairs` puts two
 * pairs on a line from `@2xl`; `marker` keeps one pair a line at every width,
 * since a timeline's dots join row to row. Needs an `@container` ancestor.
 */
export function DetailRows({
  children,
  pairs = false,
  marker = false,
}: {
  children: ReactNode;
  pairs?: boolean;
  marker?: boolean;
}) {
  return (
    <dl
      data-marker={marker || undefined}
      className={cn(
        "grid grid-cols-1 gap-x-3 gap-y-0.5 pt-1 pr-3 pb-2.5 pl-6.5 text-xs @2xs:grid-cols-[6.5rem_1fr]",
        pairs && !marker && "@2xl:grid-cols-[6.5rem_1fr_6.5rem_1fr]",
      )}
    >
      {children}
    </dl>
  );
}

/**
 * One label/value row. `copyValue` adds a "Copy <label>" button right after
 * the value; `mono` sets a code-like value (an ID, a sequence) in monospace and
 * lets it break anywhere; `truncateStart` keeps a long path on one line, cut
 * at its start, with the whole value in its title. `marker` is drawn in the
 * gutter left of the label (the caller places it absolutely).
 */
export function DetailRow({
  label,
  children,
  copyValue,
  mono = false,
  truncateStart = false,
  marker,
}: {
  label: string;
  children: ReactNode;
  copyValue?: string;
  mono?: boolean;
  truncateStart?: boolean;
  marker?: ReactNode;
}) {
  const fullText =
    copyValue ?? (typeof children === "string" ? children : undefined);
  const value = truncateStart ? (
    <span className="block truncate-start" title={fullText}>
      {children}
    </span>
  ) : (
    children
  );
  return (
    <div data-slot="detail-row" className="contents">
      <dt className="relative min-w-0 py-0.5 leading-5 text-muted-foreground">
        {marker}
        <span className="block truncate" title={label}>
          {label}
        </span>
      </dt>
      <dd
        className={cn(
          "min-w-0 py-0.5 leading-5 font-medium text-foreground",
          mono ? "font-mono break-all" : "wrap-break-word",
        )}
      >
        {copyValue === undefined ? (
          value
        ) : (
          <span className="flex max-w-full min-w-0 items-start gap-1">
            <span className="min-w-0">{value}</span>
            <span className="-my-0.5 shrink-0">
              <Button
                variant="ghost"
                size="icon-2xs"
                aria-label={`Copy ${label}`}
                title={`Copy ${label}`}
                onClick={() => {
                  copyText(label, copyValue);
                }}
              >
                <Copy />
              </Button>
            </span>
          </span>
        )}
      </dd>
    </div>
  );
}
