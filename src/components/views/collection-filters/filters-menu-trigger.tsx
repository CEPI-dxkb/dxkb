"use client";

import { useRef, useState } from "react";
import { ChevronDown, ListFilter } from "lucide-react";
import { useGridToolbarFolds } from "@/components/shared/grid/grid-toolbar";
import { PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The Filters menu's state and trigger, without its popup (`filters-menu.tsx`): a caller that
// loads the popup on first open (the Jobs list) holds the state and draws the trigger from the
// first paint, so the toolbar does not shift. `filters-menu.tsx` re-exports the state hook.

type MenuFocus = "left" | "right";

/**
 * The Filters menu's state: whether it is open, the field its right pane shows, the two search
 * boxes and which of them takes the focus on open.
 */
export function useFiltersMenuState(
  menuFields: readonly string[],
  defaultField: string | null,
) {
  const [open, setOpenState] = useState(false);
  const [field, setField] = useState<string | null>(null);
  const [leftQuery, setLeftQuery] = useState("");
  const [rightQuery, setRightQuery] = useState("");
  const focusRef = useRef<MenuFocus>("left");

  const shownField =
    field !== null && menuFields.includes(field) ? field : defaultField;

  const close = () => {
    setField(null);
    setLeftQuery("");
    setRightQuery("");
    setOpenState(false);
  };

  return {
    open,
    setOpen: (next: boolean) => {
      if (!next) {
        close();
        return;
      }
      // Commit the field the menu opens on: `defaultField` follows the
      // favorites, so a star changed while open would move the pane.
      setField((current) => current ?? defaultField);
      setOpenState(true);
    },
    shownField,
    setField,
    leftQuery,
    setLeftQuery,
    rightQuery,
    setRightQuery,
    focusTarget: () => focusRef.current,
    setFocusTarget: (target: MenuFocus) => {
      focusRef.current = target;
    },
    openAt: (target: string) => {
      setField(target);
      setLeftQuery("");
      setRightQuery("");
      focusRef.current = "right";
      setOpenState(true);
    },
  };
}

export type FiltersMenuState = ReturnType<typeof useFiltersMenuState>;

/**
 * The Filters menu's button, with the count of active filters. Drawn inside the menu's `Popover`.
 * In a one-line toolbar it shows its icon (and the count) alone under `@xl`; its name says it all.
 */
export function FiltersMenuTrigger({
  menu,
  activeCount,
  onPrefetch,
  disabled = false,
  describedBy,
}: {
  menu: FiltersMenuState;
  activeCount: number;
  /** Called on pointer enter and focus, before a press: a caller prefetches what the menu shows. */
  onPrefetch: () => void;
  /** Off: the menu does not open (a view whose list no filter applies to). */
  disabled?: boolean;
  /** The id of the element that says why it is off. */
  describedBy?: string;
}) {
  const folds = useGridToolbarFolds();
  return (
    <PopoverTrigger
      disabled={disabled}
      render={
        <button
          type="button"
          aria-describedby={describedBy}
          aria-label={
            activeCount > 0 ? `Filters, ${String(activeCount)} active` : "Filters"
          }
          onClick={() => {
            menu.setFocusTarget("left");
          }}
          onPointerEnter={onPrefetch}
          onFocus={onPrefetch}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background pr-1.5 pl-2 text-xs font-medium text-foreground shadow-xs outline-none hover:bg-foreground/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:bg-disabled aria-expanded:bg-foreground/5",
            folds && "@max-xl:px-2",
          )}
        />
      }
    >
      <ListFilter aria-hidden="true" className="size-3.5" />
      <span className={cn(folds && "@max-xl:hidden")}>{"Filters "}</span>
      {activeCount > 0 ? (
        <span className="min-w-3.5 border-l border-border pl-1.5 text-center text-2xs font-semibold text-primary tabular-nums dark:text-foreground">
          {activeCount}
        </span>
      ) : (
        <ChevronDown
          aria-hidden="true"
          className={cn("size-3 opacity-60", folds && "@max-xl:hidden")}
        />
      )}
    </PopoverTrigger>
  );
}
