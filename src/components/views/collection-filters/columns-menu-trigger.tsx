"use client";

import { useRef, useState } from "react";
import { Columns3 } from "lucide-react";
import { useGridToolbarFolds } from "@/components/shared/grid/grid-toolbar";
import { PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { CollectionColumnOption } from "./types";

// The Columns menu's state and trigger, without its popup (`columns-menu.tsx`): a caller that loads
// the popup on first open (the Workspace, `lazy-columns-menu.tsx`) holds the state and draws the
// trigger from the first paint, so the toolbar does not shift. The collection toolbar draws the
// whole menu (`ColumnsMenu`) with the page.

/** A row being dragged, as drawn: its ghost and the drop line, in px from the list's top. */
export interface ColumnDrag {
  id: string;
  from: number;
  to: number;
  ghostY: number;
  lineY: number;
}

/** The pointer behind a drag, read by the drag's animation frames. */
export interface ColumnDragPointer {
  id: string;
  from: number;
  grabOffset: number;
  clientY: number;
  frame: number;
}

/** Whether the columns differ from the default set or order. */
export function columnsCustomised(
  columns: readonly CollectionColumnOption[],
): boolean {
  return columns.some(
    (column, index) =>
      column.visible !== column.defaultVisible || column.defaultIndex !== index,
  );
}

/**
 * The Columns menu's state: whether it is open, the search, the highlighted row and a drag in
 * progress. A close clears the search and the highlight and drops the drag.
 */
export function useColumnsMenuState() {
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drag, setDrag] = useState<ColumnDrag | null>(null);
  const dragRef = useRef<ColumnDragPointer | null>(null);

  return {
    open,
    setOpen: (next: boolean) => {
      setOpenState(next);
      if (next) return;
      setQuery("");
      setActiveId(null);
      const pointer = dragRef.current;
      if (pointer) cancelAnimationFrame(pointer.frame);
      dragRef.current = null;
      setDrag(null);
    },
    query,
    setQuery,
    activeId,
    setActiveId,
    drag,
    setDrag,
    dragRef,
  };
}

export type ColumnsMenuState = ReturnType<typeof useColumnsMenuState>;

/** The Columns menu's button: how many columns show, and a dot when they differ from the default. Drawn inside the menu's `Popover`. */
export function ColumnsMenuTrigger({
  columns,
  onPrefetch,
}: {
  columns: readonly CollectionColumnOption[];
  /** Called on pointer enter and focus, before a press: a caller that loads the popup on first open starts it here. */
  onPrefetch?: () => void;
}) {
  const shownCount = columns.filter((column) => column.visible).length;
  const customised = columnsCustomised(columns);
  // In a one-line toolbar, the icon (and the customised dot) alone under @xl; the name keeps the count.
  const folds = useGridToolbarFolds();
  return (
    <PopoverTrigger
      render={
        <button
          type="button"
          // Starts with the visible text (WCAG 2.5.3).
          aria-label={`Columns ${String(shownCount)}/${String(columns.length)} shown${customised ? ", customised" : ""}`}
          onPointerEnter={onPrefetch}
          onFocus={onPrefetch}
          className={cn(
            "relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background pr-1.5 pl-2 text-xs font-medium text-foreground shadow-xs outline-none hover:bg-foreground/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-foreground/5",
            folds && "@max-xl:px-2",
          )}
        />
      }
    >
      <Columns3 aria-hidden="true" className="size-3.5" />
      <span className={cn(folds && "@max-xl:hidden")}>{"Columns "}</span>
      <span
        className={cn(
          "border-l border-border pl-1.5 text-2xs font-medium text-muted-foreground tabular-nums",
          folds && "@max-xl:hidden",
        )}
      >
        {shownCount}/{columns.length}
      </span>
      {customised && (
        <span
          aria-hidden="true"
          title="Differs from the default columns"
          className="absolute -top-0.5 -right-0.5 size-2 rounded-full border-2 border-background bg-primary"
        />
      )}
    </PopoverTrigger>
  );
}
