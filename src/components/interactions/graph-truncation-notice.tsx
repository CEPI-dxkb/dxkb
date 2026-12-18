"use client";

import { useId } from "react";
import { TriangleAlert } from "lucide-react";

import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatInteger } from "@/lib/number-format";

/** `total` is passed only when it is known to be past `limit` (the Graph's `totalShown`). */
export function graphTruncationTitle(limit: number, total?: number): string {
  return total === undefined
    ? `Showing the first ${formatInteger(limit)} interactions`
    : `Showing the first ${formatInteger(limit)} of ${formatInteger(total)} interactions`;
}

export const graphTruncationReason =
  "The graph can't draw them all. Narrow with search or Filters, or use the Table to see every interaction.";

interface GraphTruncationNoticeProps {
  limit: number;
  total?: number;
}

/**
 * Its container passes pointer events to the canvas; only the trigger takes them. With no background, dark themes
 * take `destructive-inverse` (plain `destructive` is 2.9:1 on bvbrc-dark, `graph-notice-contrast.test.ts`), and the
 * trigger keeps a 24px hit area (WCAG 2.5.8).
 */
export function GraphTruncationNotice({
  limit,
  total,
}: GraphTruncationNoticeProps) {
  const titleId = useId();
  return (
    <div
      role="status"
      className="flex items-center gap-1 self-start px-1 text-2xs text-destructive dark:text-destructive-inverse"
    >
      <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />
      <span id={titleId}>{graphTruncationTitle(limit, total)}</span>
      <span aria-hidden="true">·</span>
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Why is the graph limited?"
              className="pointer-events-auto inline-flex min-h-6 min-w-6 items-center justify-center rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        >
          Why?
        </PopoverTrigger>
        {/* Named by the title beside the trigger, which the popover does not repeat. */}
        <PopoverContent align="start" aria-labelledby={titleId}>
          <PopoverDescription>{graphTruncationReason}</PopoverDescription>
        </PopoverContent>
      </Popover>
    </div>
  );
}
