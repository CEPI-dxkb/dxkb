"use client";

import type React from "react";
import { useId, type CSSProperties } from "react";
import { FlexRender, type Header, type RowData } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { TableHead } from "@/components/ui/table";
import { GridSortButton } from "./grid/grid-sort-button";
import type { FileTableLook } from "@/lib/grid/density";
import type { FileTableFeatures, FileTableSort } from "./file-table";
import { clsx } from "cn";

function columnSizeValue(size: number | undefined) {
  return size === undefined ? undefined : `${String(size)}px`;
}

/** A header's text, or its column id when the header renders something else. */
export function getColumnLabel(header: unknown, fallbackId: string): string {
  return typeof header === "string" && header.length > 0 ? header : fallbackId;
}

interface DraggableTableHeaderProps<T extends RowData> {
  header: Header<FileTableFeatures, T>;
  size: number | undefined;
  widthSetting: number | undefined;
  isResizing: boolean;
  /** Pinned to the left edge (`stickyFirstColumn`, on the first visible column). */
  sticky: boolean;
  /** This column is the one being dragged. */
  isDragging: boolean;
  /** The edge a drop on this cell would put the dragged column at, if any. */
  dropEdge: "left" | "right" | null;
  /** The id of the screen-reader instructions for the keyboard handle. */
  reorderInstructionsId: string;
  onDragStart: (columnId: string, event: React.DragEvent<HTMLElement>) => void;
  onDragOver: (columnId: string, event: React.DragEvent<HTMLElement>) => void;
  onDragLeave: (columnId: string, event: React.DragEvent<HTMLElement>) => void;
  onDrop: (columnId: string, event: React.DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onKeyboardReorder: (columnId: string, delta: -1 | 1) => void;
  /** `files`: the file list's quiet header (no column rule, a quiet sort pill). */
  look: FileTableLook;
  onResizeStart: (
    columnId: string,
    event: React.PointerEvent<HTMLElement>,
  ) => void;
  onSort: (field: string) => void;
  sort: FileTableSort;
}

/**
 * One FileTable header cell: the column's sort pill (`GridSortButton`), a
 * native drag-and-drop reorder handle (Left and Right arrows move the column
 * from the keyboard) and a resize handle. Its own module so a test can count
 * its renders.
 */
export function DraggableTableHeader<T extends RowData>({
  header,
  size,
  widthSetting,
  isResizing,
  sticky,
  isDragging,
  dropEdge,
  reorderInstructionsId,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onKeyboardReorder,
  look,
  onResizeStart,
  onSort,
  sort,
}: DraggableTableHeaderProps<T>) {
  const labelId = useId();

  const meta = header.column.columnDef.meta;
  const style = {
    "--col-size": columnSizeValue(size),
  } as CSSProperties;

  const isFirst = header.index === 0;
  const className = clsx(
    // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
    meta?.headerClassName ?? (isFirst ? "pl-6" : "pl-2"),
    // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
    meta?.className ?? "",
    "group/th w-(--col-size) max-w-(--col-size) min-w-(--col-size) whitespace-nowrap",
    // A sticky cell is its own handles' containing block. It stacks above the
    // other cells' resize handles (`z-10`), which would otherwise catch the
    // pointer as a scrolled column's edge passes beneath it. The other cells
    // take no z-index at rest: a positioned cell with one is a stacking
    // context, so the next cell's opaque background would paint over this
    // cell's half of the resize handle.
    sticky ? "sticky left-0 z-20" : "relative",
    isDragging && "z-20 opacity-80",
  );
  const isLast = header.index === (header.headerGroup?.headers.length ?? 0) - 1;

  const sortField = meta?.sortField;
  const label = getColumnLabel(header.column.columnDef.header, header.column.id);
  const direction =
    sortField !== undefined && sort.field === sortField ? sort.direction : false;
  const ariaSort =
    sortField === undefined
      ? undefined
      : direction === "asc"
        ? "ascending"
        : direction === "desc"
          ? "descending"
          : "none";
  const minSize = header.column.columnDef.minSize ?? 40;
  const maxSize = header.column.columnDef.maxSize ?? 1000;
  const resizeWithKeyboard = (delta: number) => {
    const nextSize = Math.min(
      maxSize,
      Math.max(minSize, header.column.getSize() + delta),
    );
    header.getContext().table.setColumnSizing((current) => ({
      ...current,
      [header.column.id]: nextSize,
    }));
  };

  return (
    <TableHead
      colSpan={header.colSpan}
      data-column-id={header.column.id}
      aria-sort={ariaSort}
      aria-labelledby={labelId}
      variant={look === "files" ? "files" : "grid"}
      className={className}
      style={style}
      onDragOver={(event) => {
        onDragOver(header.column.id, event);
      }}
      onDragLeave={(event) => {
        onDragLeave(header.column.id, event);
      }}
      onDrop={(event) => {
        onDrop(header.column.id, event);
      }}
    >
      {dropEdge && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-1 z-20 w-0.5 bg-info",
            dropEdge === "left" ? "left-0" : "right-0",
          )}
        />
      )}
      {/* The whole cell drags (a drag needs a movement, so a press on the sort
          pill still sorts); the keyboard moves the column from the handle
          under the label, a sibling of the pill, so that neither control sits
          inside the other. The cell takes its name from the pill or the label
          alone (`aria-labelledby`), so the handle's "Reorder … column" is not
          read with every cell of the column. The handle is a keyboard control:
          the drag surface over it takes the pointer in the cell's free area, so
          the handle is no second pointer target beside the pill (axe
          "target-size": the strip the pill left uncovered was under 24 px in
          narrow columns), and only the surface stops a touch from scrolling the
          table. */}
      <div
        draggable
        onDragStart={(event) => {
          onDragStart(header.column.id, event);
        }}
        onDragEnd={onDragEnd}
        className="relative flex w-full min-w-0 cursor-grab items-center gap-1 select-none active:cursor-grabbing"
      >
        <span
          role="button"
          tabIndex={0}
          aria-label={`Reorder ${label} column`}
          aria-roledescription="sortable"
          aria-describedby={reorderInstructionsId}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              event.stopPropagation();
              onKeyboardReorder(header.column.id, -1);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              event.stopPropagation();
              onKeyboardReorder(header.column.id, 1);
            }
          }}
          className="absolute inset-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <span
          aria-hidden
          data-slot="grid-drag-surface"
          className="absolute inset-0 touch-none"
        />
        {sortField ? (
          <span id={labelId} className="relative flex min-w-0">
            <GridSortButton
              label={label}
              direction={direction}
              quiet={look === "files"}
              onToggle={() => {
                onSort(sortField);
              }}
            />
          </span>
        ) : (
          <span id={labelId} className="relative min-w-0 truncate px-1.5">
            <FlexRender header={header} />
          </span>
        )}
      </div>
      {header.column.getCanResize() && (
        // A child of the cell, not its content box, so it spans the full header
        // height; the last column's hit area stays inside so the table does not
        // overflow its scroll box.
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${label} column`}
          aria-valuemin={minSize}
          aria-valuemax={maxSize}
          aria-valuenow={widthSetting}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              resizeWithKeyboard(-10);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              resizeWithKeyboard(10);
            }
          }}
          onPointerDown={(event) => {
            onResizeStart(header.column.id, event);
          }}
          onDoubleClick={() => {
            header.column.resetSize();
          }}
          className={cn(
            "group/resize absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none select-none focus-visible:outline-2 focus-visible:outline-primary",
            !isLast && "translate-x-1/2",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute inset-y-2 transition-colors",
              isLast ? "right-0" : "left-1/2 -translate-x-1/2",
              isResizing
                ? "w-0.5 bg-info"
                : look === "files"
                  ? // The file list has no column rules: the mark shows while the
                    // pointer is over the header cell or the handle has the
                    // focus. Hidden by opacity, not a transparent fill: a
                    // `group-hover/th:` fill would come after (and beat) the
                    // handle's own `group-hover/resize:` fill, since the cell is
                    // hovered whenever the handle is.
                    "w-px bg-border opacity-0 group-hover/resize:w-0.5 group-hover/resize:bg-info/50 group-hover/th:opacity-100 group-focus-visible/resize:w-0.5 group-focus-visible/resize:bg-info group-focus-visible/resize:opacity-100"
                  : "w-px bg-border group-hover/resize:w-0.5 group-hover/resize:bg-info/50 group-focus-visible/resize:w-0.5 group-focus-visible/resize:bg-info",
            )}
          />
        </div>
      )}
    </TableHead>
  );
}
