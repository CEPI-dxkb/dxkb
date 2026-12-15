"use client";

import { useState } from "react";
import { Popover } from "@/components/ui/popover";
import type { FiltersMenuContentProps } from "./filters-menu";
import { FiltersMenuTrigger } from "./filters-menu-trigger";
import {
  LazyFiltersMenuContent,
  preloadFiltersMenuContent,
} from "./lazy-filters-menu";

type LazyFiltersPopoverProps = Omit<
  FiltersMenuContentProps,
  | "groupOf"
  | "isDefined"
  | "favoriteFields"
  | "onToggleFavorite"
  | "refreshing"
  | "facetsUnavailable"
> & {
  /** The trigger's count of active filters. */
  activeCount: number;
  /** Called beside the popup's own preload, on pointer enter and focus: what a pick will draw. */
  onPrefetch?: () => void;
  /** Off: the menu does not open. */
  disabled?: boolean;
  /** The id of the element that says why it is off. */
  describedBy?: string;
};

const noFavorites: ReadonlySet<string> = new Set();

/**
 * The Filters menu for a list whose filters are its own few fields (the Jobs list, the
 * Workspace): no favorite stars, no facet reads. The trigger is drawn from the first paint and the
 * popup loads on its first open (preloaded when the pointer or the focus reaches the trigger), so
 * the menu's code stays out of the page's first load. The popup stays mounted after its first
 * open, so a close still plays its exit. The collection pages draw `FiltersMenu` itself.
 */
export function LazyFiltersPopover({
  menu,
  activeCount,
  onPrefetch,
  disabled,
  describedBy,
  ...content
}: LazyFiltersPopoverProps) {
  const [contentMounted, setContentMounted] = useState(false);
  return (
    <Popover
      open={menu.open}
      onOpenChange={(open) => {
        if (open) setContentMounted(true);
        menu.setOpen(open);
      }}
    >
      <FiltersMenuTrigger
        menu={menu}
        activeCount={activeCount}
        onPrefetch={() => {
          preloadFiltersMenuContent();
          onPrefetch?.();
        }}
        disabled={disabled}
        describedBy={describedBy}
      />
      {(contentMounted || menu.open) && (
        <LazyFiltersMenuContent
          menu={menu}
          groupOf={() => "other"}
          isDefined={() => false}
          favoriteFields={noFavorites}
          onToggleFavorite={() => undefined}
          refreshing={false}
          facetsUnavailable={false}
          {...content}
        />
      )}
    </Popover>
  );
}
