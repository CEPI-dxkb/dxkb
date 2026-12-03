import { useRef, type MouseEvent, type Ref } from "react";
import { ChevronDown } from "lucide-react";

import { sectionHeadingId } from "@/components/search/all-types/reading-position";
import {
  matchesLabel,
  nodeState,
  TimelineNode,
} from "@/components/search/all-types/timeline-node";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCompact, type TypeResults } from "@/lib/search/all-types-search";

/** The phone bar's shape while loading, so the results do not drop by it. */
export function ResultsTimelineBarSkeleton() {
  return (
    <div aria-hidden className="border-b bg-card shadow-sm lg:hidden">
      <div className="flex h-11 items-center gap-2 px-gutter">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="ml-auto h-7 w-24 rounded-md" />
      </div>
      <div className="relative mx-gutter mb-2 flex justify-between">
        <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-muted-foreground/15" />
        {Array.from({ length: 10 }, (_, index) => (
          <span
            key={index}
            className="relative size-6 rounded-full border border-border bg-card"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Below `lg` the timeline turns into a white strip pinned at the top of the
 * scroller: the data type being read (no card heading pins on this page, so
 * the bar names it), a menu of every data type, and a horizontal track of the
 * same icon nodes (each a 24px jump button, the minimum touch target), filled
 * through `--progress-bar`.
 */
export function ResultsTimelineBar({
  ref,
  types,
  activeIndex,
  onSelect,
}: {
  ref: Ref<HTMLDivElement>;
  types: TypeResults[];
  activeIndex: number;
  onSelect: (id: string, event?: MouseEvent<HTMLElement>) => void;
}) {
  const found = types.filter((type) => type.count > 0);
  const current = types.at(activeIndex);
  const position = found.findIndex((type) => type.id === current?.id) + 1;
  // A type picked by keyboard: the closing menu hands focus to its card's
  // heading (as a timeline node does) instead of back to "Jump to".
  const keyboardPick = useRef<string | null>(null);
  const finalFocus = () => {
    const id = keyboardPick.current;
    keyboardPick.current = null;
    return (id && document.getElementById(sectionHeadingId(id))) || true;
  };

  return (
    <div
      ref={ref}
      className="sticky top-0 z-20 border-b bg-card shadow-sm lg:hidden"
    >
      <div className="flex h-11 items-center gap-2 px-gutter">
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-semibold">{current?.label}</span>
          <span className="text-muted-foreground tabular-nums">
            {" · "}
            {position} of {found.length}
          </span>
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Jump to a data type"
              />
            }
          >
            Jump to <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-64"
            finalFocus={finalFocus}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>Data types</DropdownMenuLabel>
              {types.map((type, index) => {
                const state = nodeState(type, index, activeIndex);
                return (
                  <DropdownMenuItem
                    key={type.id}
                    disabled={state === "empty"}
                    onClick={(event) => {
                      // No pointer: Enter or Space (`detail` 0).
                      keyboardPick.current =
                        event.detail === 0 ? type.id : null;
                      onSelect(type.id);
                    }}
                  >
                    <TimelineNode type={type} state={state} size="bar" />
                    <span
                      className="min-w-0 flex-1 truncate data-current:font-semibold"
                      data-current={state === "current" || undefined}
                    >
                      {type.label}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {state === "empty"
                        ? "No matches"
                        : formatCompact(type.count)}
                    </span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="relative mx-gutter mb-2">
        <span
          aria-hidden
          data-timeline-bar-track
          className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 overflow-hidden rounded-full bg-muted-foreground/30"
        >
          <span className="absolute inset-0 origin-left scale-x-(--progress-bar) bg-primary dark:bg-link" />
        </span>
        <ol
          aria-label="Data types on this page"
          className="relative flex items-center justify-between"
        >
          {types.map((type, index) => {
            const state = nodeState(type, index, activeIndex);
            return (
              <li key={type.id} className="flex">
                {state === "empty" ? (
                  <span
                    role="img"
                    aria-label={matchesLabel(type)}
                    title={`${type.label}: no matches`}
                    className="flex"
                  >
                    <TimelineNode type={type} state={state} size="bar" />
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-current={state === "current" ? "location" : undefined}
                    aria-label={matchesLabel(type)}
                    title={type.label}
                    onClick={(event) => {
                      onSelect(type.id, event);
                    }}
                    className="group/node flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  >
                    <TimelineNode type={type} state={state} size="bar" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
