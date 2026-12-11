"use client";

import type React from "react";
import { useId, type CSSProperties } from "react";
import { FlexRender, type Header, type RowData } from "@tanstack/react-table";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { TableHead } from "@/components/ui/table";
import { GridSortButton } from "./grid/grid-sort-button";
import type { FileTableFeatures, FileTableSort } from "./file-table";
import { clsx } from "cn";

function columnSizeValue(size: number | undefined) {
  return size === undefined ? undefined : `${String(size)}px`;
}

interface DraggableTableHeaderProps<T extends RowData> {
  header: Header<FileTableFeatures, T>;
  size: number | undefined;
  widthSetting: number | undefined;
  isResizing: boolean;
  /** Pinned to the left edge (`stickyFirstColumn`, on the first visible column). */
  sticky: boolean;
  onResizeStart: (
    columnId: string,
    event: React.PointerEvent<HTMLElement>,
  ) => void;
  onSort: (field: string) => void;
  sort: FileTableSort;
}

/**
 * One FileTable header cell: the column's sort pill (`GridSortButton`), a
 * dnd-kit reorder handle and a resize handle. Its own module so a test can
 * count its renders.
 */
export function DraggableTableHeader<T extends RowData>({
  header,
  size,
  widthSetting,
  isResizing,
  sticky,
  onResizeStart,
  onSort,
  sort,
}: DraggableTableHeaderProps<T>) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: header.column.id,
  });
  const labelId = useId();

  const meta = header.column.columnDef.meta;
  const style = {
    "--col-size": columnSizeValue(size),
    "--drag-transform": CSS.Translate.toString(transform),
    transition,
  } as CSSProperties;

  const isFirst = header.index === 0;
  const className = clsx(
    // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
    meta?.headerClassName ?? (isFirst ? "pl-6" : "pl-2"),
    // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
    meta?.className ?? "",
    "group/th w-(--col-size) max-w-(--col-size) min-w-(--col-size) transform-(--drag-transform) whitespace-nowrap",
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
  const headerLabel = header.column.columnDef.header;
  const label = typeof headerLabel === "string" ? headerLabel : header.column.id;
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
    const size = Math.min(
      maxSize,
      Math.max(minSize, header.column.getSize() + delta),
    );
    header.getContext().table.setColumnSizing((current) => ({
      ...current,
      [header.column.id]: size,
    }));
  };

  return (
    <TableHead
      ref={setNodeRef}
      colSpan={header.colSpan}
      data-column-id={header.column.id}
      aria-sort={ariaSort}
      aria-labelledby={labelId}
      variant="divider-strong-muted"
      className={className}
      style={style}
    >
      {/* The whole cell drags (the sensors wait for a movement, so a press on
          the sort pill still sorts); the keyboard picks the column up from the
          handle under the label, a sibling of the pill, so that neither control
          sits inside the other. The cell takes its name from the pill or the
          label alone (`aria-labelledby`), so the handle's "Move … column" is
          not read with every cell of the column, and only the handle stops a
          touch from scrolling the table. */}
      <div
        {...listeners}
        className="relative flex w-full min-w-0 cursor-grab items-center gap-1 select-none active:cursor-grabbing"
      >
        <span
          ref={setActivatorNodeRef}
          {...attributes}
          aria-label={`Move ${label} column`}
          className="absolute inset-0 touch-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        {sortField ? (
          <span id={labelId} className="relative flex min-w-0">
            <GridSortButton
              label={label}
              direction={direction}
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
                : "w-px bg-border group-hover/resize:w-0.5 group-hover/resize:bg-info/50 group-focus-visible/resize:w-0.5 group-focus-visible/resize:bg-info",
            )}
          />
        </div>
      )}
    </TableHead>
  );
}
