import type { ComponentType, ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatInteger } from "@/lib/number-format";

type ChipTone = "success" | "destructive" | "warning" | "info" | "neutral";

/**
 * A resting chip's icon in the tone (a non-text mark: 3:1 on the rest tint, which the panel tones
 * test checks). A pressed chip's check is `text-foreground` instead, since the tone is under 3:1
 * on its deeper fill in some themes; the full-strength border carries the tone there.
 */
const chipIconClass: Record<ChipTone, string> = {
  success: "text-tone-success",
  destructive: "text-destructive",
  warning: "text-warning",
  info: "text-info",
  neutral: "text-muted-foreground",
};

export interface GridStatusChipItem<T extends string = string> {
  /** What `onToggle` receives and `active` holds. */
  value: T;
  /** Lower-case noun after the count: "failed". */
  label: string;
  count: number;
  tone: ChipTone;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

interface GridStatusChipsProps<T extends string> {
  /** The group's accessible name. */
  label: string;
  items: readonly GridStatusChipItem<T>[];
  /** The values that are in the filter. */
  active: ReadonlySet<T>;
  /** Adds the value to the filter, or removes it when it is in; never replaces the set. */
  onToggle: (value: T) => void;
  /** Already condensed for display; shown in place of the chips. */
  error?: string;
  /** Already condensed; the counts shown are the last read's, and a later refresh failed. */
  staleError?: string;
}

/**
 * Status counts that double as a multi-select filter. A pressed chip shows a check and a deeper
 * tint. The label sits visually hidden below `@4xl`, where only the count and icon fit, but stays
 * the chip's accessible name.
 */
export function GridStatusChips<T extends string>({
  label,
  items,
  active,
  onToggle,
  error,
  staleError,
}: GridStatusChipsProps<T>) {
  if (error !== undefined) return <ChipsNote>Counts unavailable: {error}</ChipsNote>;
  return (
    <>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap items-center gap-1"
      >
        {items.map((item) => {
          const pressed = active.has(item.value);
          const Icon = pressed ? Check : item.icon;
          return (
            <Tooltip key={item.value}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="status-chip"
                    size="chip"
                    data-tone={item.tone}
                    aria-pressed={pressed}
                    onClick={() => {
                      onToggle(item.value);
                    }}
                  />
                }
              >
                <Icon
                  aria-hidden
                  className={
                    pressed ? "text-foreground" : chipIconClass[item.tone]
                  }
                />
                <span className="font-semibold tabular-nums">
                  {formatInteger(item.count)}
                </span>
                {/* The space keeps the accessible name "63 failed" whichever spans are drawn. */}
                {" "}
                <span className="sr-only @4xl:not-sr-only">{item.label}</span>
              </TooltipTrigger>
              <TooltipContent>
                {pressed
                  ? `Showing ${item.label}; click to remove`
                  : `Filter to ${item.label}`}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      {staleError !== undefined ? (
        <ChipsNote>Counts may be out of date: {staleError}</ChipsNote>
      ) : null}
    </>
  );
}

function ChipsNote({ children }: { children: ReactNode }) {
  return (
    <span
      role="status"
      className="flex min-w-0 items-center gap-1 text-muted-foreground"
    >
      <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-warning" />
      {children}
    </span>
  );
}
