import {
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";

import {
  matchesText,
  nodeState,
  TimelineNode,
} from "@/components/search/all-types/timeline-node";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCompact, type TypeResults } from "@/lib/search/all-types-search";
import { cn } from "@/lib/utils";

/** The node a roving key press lands on, or `null` for any other key. */
function rovingTarget(key: string, from: number, last: number): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(last, from + 1);
    case "ArrowUp":
      return Math.max(0, from - 1);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

function nodeIndexOf(target: EventTarget, fallback: number): number {
  if (!(target instanceof HTMLElement)) return fallback;
  const value = target.closest("[data-node]")?.getAttribute("data-node");
  return value === null || value === undefined ? fallback : Number(value);
}

/**
 * The track runs from the first node's centre to the last's, 24px from the
 * column's left edge in both widths (the centre of the 48px collapsed
 * column), so collapsing moves nothing. Its fill reads `--progress` (0 to 1),
 * which the page writes on its scroller.
 */
function Track() {
  return (
    <span
      aria-hidden
      className="absolute inset-y-6 left-6 w-0.5 -translate-x-1/2 overflow-hidden rounded-full bg-muted-foreground/30"
    >
      <span className="absolute inset-0 origin-top scale-y-(--progress) bg-primary dark:bg-link" />
    </span>
  );
}

/**
 * The left column of the All Data Types page: a scroll timeline of the page,
 * one icon node per data type on a track that fills as the page scrolls; not
 * a tab rail. It collapses like every DXKB left column (chevron, `⌘B`/`Ctrl+B`,
 * the same remembered preference as the view rail) to the bare track of
 * icons, which keep a tooltip each. The nodes are one tab stop with roving
 * focus: arrows, Home and End move between them, Enter or Space jumps.
 */
export function ResultsTimeline({
  types,
  activeIndex,
  collapsed,
  onToggle,
  onSelect,
  onTop,
}: {
  types: TypeResults[];
  activeIndex: number;
  collapsed: boolean;
  onToggle: () => void;
  onSelect: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
  onTop: () => void;
}) {
  const [isMac] = useState(
    () =>
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent),
  );
  const [cursor, setCursor] = useState<number | null>(null);
  const shortcutKey = isMac ? "⌘B" : "Ctrl+B";
  const firstFound = Math.max(
    0,
    types.findIndex((type) => type.count > 0),
  );
  const tabStop = cursor ?? (activeIndex >= 0 ? activeIndex : firstFound);

  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    const from = nodeIndexOf(event.target, tabStop);
    const next = rovingTarget(event.key, from, types.length - 1);
    if (next === null) return;
    event.preventDefault();
    setCursor(next);
    event.currentTarget
      .querySelector<HTMLElement>(`[data-node="${String(next)}"]`)
      ?.focus();
  };

  const onBlur = (event: FocusEvent<HTMLOListElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setCursor(null);
  };

  return (
    <nav
      aria-label="Data types"
      data-collapsed={collapsed || undefined}
      className={cn(
        "group/timeline sticky top-0 hidden max-h-(--scroller-height) shrink-0 flex-col self-start py-flow transition-[width] duration-150 ease-out motion-reduce:transition-none lg:flex",
        collapsed ? "w-12" : "w-64",
      )}
    >
      <div className="flex h-8 items-center gap-2 pr-1.5 group-data-collapsed/timeline:pr-0">
        <h2 className="truncate pl-2.5 text-sm font-semibold text-muted-foreground group-data-collapsed/timeline:hidden">
          Data types
        </h2>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`${collapsed ? "Expand" : "Collapse"} the data type timeline`}
                aria-expanded={!collapsed}
                onClick={onToggle}
                className={collapsed ? "mx-auto" : "ml-auto"}
              >
                {collapsed ? <ChevronRight /> : <ChevronLeft />}
              </Button>
            }
          />
          <TooltipContent side="right">
            {collapsed ? "Expand" : "Collapse"} ({shortcutKey})
          </TooltipContent>
        </Tooltip>
      </div>
      {/* In a short window the nodes scroll here, capped to the scroller's
          height (`--scroller-height`, written by `trackReading`); the
          negative margin and padding leave room for the focus rings. */}
      <div className="scrollbar-themed -mx-1 -mb-1 min-h-0 overflow-y-auto overscroll-contain px-1 pb-1">
      <div className="relative mt-1">
        <Track />
        <ol className="relative" onKeyDown={onKeyDown} onBlur={onBlur}>
          {types.map((type, index) => {
            const state = nodeState(type, index, activeIndex);
            const empty = state === "empty";
            return (
              <li key={type.id}>
                <Tooltip disabled={!collapsed}>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        data-node={index}
                        tabIndex={index === tabStop ? 0 : -1}
                        aria-current={
                          state === "current" ? "location" : undefined
                        }
                        aria-disabled={empty || undefined}
                        onFocus={() => {
                          setCursor(index);
                        }}
                        onClick={(event) => {
                          if (!empty) onSelect(type.id, event);
                        }}
                        className="group/node flex h-12 w-full items-center gap-3 rounded-md pr-3 pl-2.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-collapsed/timeline:focus-visible:ring-0 aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground"
                      >
                        <TimelineNode type={type} state={state} />
                        <span
                          title={type.label}
                          className={cn(
                            "min-w-0 flex-1 truncate underline-offset-4 group-aria-[current=location]/node:font-semibold group-data-collapsed/timeline:sr-only",
                            !empty && "group-hover/node:underline",
                          )}
                        >
                          {type.label}
                        </span>
                        {/* The name comes from this text, so it holds what is
                            shown ("Genomes 112.4K matches"), as label-in-name
                            asks; the spaces are text nodes, which an
                            accessible name keeps between spans. */}{" "}
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums group-data-collapsed/timeline:sr-only">
                          {empty ? (
                            "No matches"
                          ) : (
                            <>
                              {formatCompact(type.count)}{" "}
                              <span className="sr-only">
                                {type.count === 1 ? "match" : "matches"}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    }
                  />
                  <TooltipContent side="right">
                    <span className="font-medium">{type.label}</span>
                    <span className="tabular-nums">
                      {" · "}
                      {matchesText(type.count)}
                    </span>
                  </TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ol>
      </div>
      </div>
      <Tooltip disabled={!collapsed}>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onTop}
              className="invisible mt-2 ml-2.5 self-start group-data-collapsed/timeline:mx-auto group-data-collapsed/timeline:flex group-data-scrolled/page:visible"
            >
              <ArrowUp />
              <span className="group-data-collapsed/timeline:sr-only">
                Back to top
              </span>
            </Button>
          }
        />
        <TooltipContent side="right">Back to top</TooltipContent>
      </Tooltip>
    </nav>
  );
}

export function ResultsTimelineSkeleton({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      aria-hidden
      data-collapsed={collapsed || undefined}
      className={cn(
        "group/timeline hidden shrink-0 self-start py-flow lg:block",
        collapsed ? "w-12" : "w-64",
      )}
    >
      <div className="flex h-8 items-center">
        <Skeleton className="ml-2.5 h-3.5 w-20 group-data-collapsed/timeline:hidden" />
      </div>
      <div className="relative mt-1">
        <span className="absolute inset-y-6 left-6 w-0.5 -translate-x-1/2 rounded-full bg-muted-foreground/15" />
        {Array.from({ length: 10 }, (_, index) => (
          <div
            key={index}
            className="relative flex h-12 items-center gap-3 pr-3 pl-2.5"
          >
            <span className="size-7 shrink-0 rounded-full border border-border bg-card" />
            <Skeleton className="h-3 w-24 group-data-collapsed/timeline:hidden" />
            <Skeleton className="ml-auto h-3 w-8 group-data-collapsed/timeline:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}
