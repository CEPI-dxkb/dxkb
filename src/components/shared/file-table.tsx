"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  columnOrderingFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  metaHelper,
  tableFeatures,
  useTable,
  type ColumnDef,
  type Row,
  type RowData,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { gridRowHeightPx, type GridDensity } from "@/lib/grid/density";
import {
  applyBooleanOverrides,
  applyColumnOrder,
  diffBooleanOverrides,
  sameOrder,
} from "@/lib/table-layout";
import { useTableLayout } from "@/hooks/use-table-layout";
import type { CollectionColumnControls } from "@/components/views/collection-filters/types";
import { resizeColumns, type ColumnResizeStart } from "./column-resize";
import { followPointer } from "./pointer-drag";
import { DraggableTableHeader, getColumnLabel } from "./file-table-header";
import {
  FileTableVirtualBody,
  useFileTableWindow,
  type FileTableScrollToRow,
} from "./file-table-virtual-body";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { clsx } from "cn";

export { useFileTableWindow, type FileTableWindow } from "./file-table-virtual-body";

export interface FileTableSort {
  field: string;
  direction: "asc" | "desc";
}

export interface FileTableColumnMeta {
  className?: string;
  headerClassName?: string;
  sortField?: string;
}

const fileTableFeatures = tableFeatures({
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  columnVisibilityFeature,
  columnMeta: metaHelper<FileTableColumnMeta>(),
});

export type FileTableFeatures = typeof fileTableFeatures;

/**
 * The columns the user saved in `useTableLayout(layoutKey)` decide what shows:
 * their order, their widths, and the ones they hid (`visibility`), which the
 * Columns menu writes through `useFileTableColumnControls`.
 */
export interface FileTableProps<T extends RowData> {
  data: T[];
  columns: ColumnDef<FileTableFeatures, T>[];
  defaultColumnOrder: string[];
  layoutKey: string;
  isLoading: boolean;
  getRowId: (row: T) => string;
  sort: FileTableSort;
  onSort: (field: string) => void;
  dndId?: string;
  /**
   * The body: rows from `useFileTableBody()`, drawn for the window
   * `useFileTableWindow()` holds, between `<FileTableSpacer edge="top" />` and
   * `<FileTableSpacer edge="bottom" />`. Every row is one `--grid-row-h` tall.
   */
  children: ReactNode;
  skeleton?: ReactNode;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  ariaLabel?: string;
  tabIndex?: number;
  /** Row height; the owner reads the preference (`useGridDensity`). Default compact. */
  density?: GridDensity;
  /** Pins the first visible column's header; the owner pins that column's cells. */
  stickyFirstColumn?: boolean;
  /** Rows the body draws above the data rows (Workspace's leading and parent rows). */
  leadingRowCount?: number;
  /**
   * The keyboard cursor's index in `data`, negative for none (the cursor is on
   * a leading row, or nowhere). Unset, the arrows scroll nothing; set, the
   * frame after an ArrowUp or ArrowDown scrolls the cursor row into view.
   */
  cursorIndex?: number;
}

export interface FileTableHandle {
  focus: () => void;
  /** Scrolls a row (by its index in `data`) into view; a negative index scrolls to the top. */
  scrollToRow: (index: number) => void;
}

export interface TableSkeletonColumn {
  id: string;
  isFirst?: boolean;
}

/** A column as the Columns menu lists it, in its default place. */
export interface FileTableColumn {
  id: string;
  label: string;
}

type FileTableColumnSizes = Record<string, number>;

/**
 * Body rows carry no widths: fixed layout takes every column's width from the
 * header row. `columnOrder` holds the visible columns only.
 */
interface FileTableBodyContextValue<T extends RowData> {
  rows: Row<FileTableFeatures, T>[];
  columnOrder: string[];
  colSpan: number;
}

const FileTableBodyContext =
  createContext<FileTableBodyContextValue<Record<string, unknown>> | null>(null);

export function useFileTableBody<T extends RowData>() {
  const context = useContext(FileTableBodyContext);
  if (!context) {
    throw new Error("useFileTableBody must be used within FileTable");
  }
  return context as FileTableBodyContextValue<T>;
}

/**
 * Stands in for the data rows outside the window, above (`top`) or below
 * (`bottom`) it; nothing while there are none.
 */
export function FileTableSpacer({ edge }: { edge: "top" | "bottom" }) {
  const { paddingTop, paddingBottom } = useFileTableWindow();
  const height = edge === "top" ? paddingTop : paddingBottom;
  if (height <= 0) return null;
  return (
    <tr aria-hidden>
      {edge === "top" ? (
        <td
          className="h-(--pad-top) p-0"
          style={{ "--pad-top": `${String(height)}px` } as CSSProperties}
        />
      ) : (
        <td
          className="h-(--pad-bottom) p-0"
          style={{ "--pad-bottom": `${String(height)}px` } as CSSProperties}
        />
      )}
    </tr>
  );
}

/** Hidden ids, sorted, as one string: a stable memo key for the saved visibility. */
function hiddenColumnsKey(visibility: Record<string, boolean> | undefined) {
  return JSON.stringify(
    Object.entries(visibility ?? {})
      .filter(([, visible]) => !visible)
      .map(([id]) => id)
      .sort(),
  );
}

/**
 * The Columns menu's controls for a FileTable: the toolbar sits outside the
 * table, so this reads and writes the same shared store,
 * `useTableLayout(layoutKey)`. Every column is listed; one hidden only by a
 * breakpoint class shows as visible.
 */
export function useFileTableColumnControls(
  layoutKey: string,
  columns: FileTableColumn[],
): CollectionColumnControls {
  const [tableLayout, updateTableLayout] = useTableLayout(layoutKey);
  const defaultOrder = columns.map((column) => column.id);
  const defaultVisibility = Object.fromEntries(
    defaultOrder.map((id) => [id, true]),
  );
  const visibility = applyBooleanOverrides(
    defaultVisibility,
    tableLayout.visibility,
  );
  const labels = new Map(columns.map((column) => [column.id, column.label]));
  return {
    columns: applyColumnOrder(defaultOrder, tableLayout.order).map((id) => ({
      id,
      label: labels.get(id) ?? id,
      visible: visibility[id],
      defaultVisible: true,
      defaultIndex: defaultOrder.indexOf(id),
    })),
    setColumns: ({ visibility: shown, order }) => {
      updateTableLayout((current) => ({
        ...(shown && {
          visibility: diffBooleanOverrides(defaultVisibility, {
            ...applyBooleanOverrides(defaultVisibility, current.visibility),
            ...shown,
          }),
        }),
        ...(order && {
          order: sameOrder(order, defaultOrder) ? undefined : order,
        }),
      }));
    },
    resetColumns: () => {
      updateTableLayout({ visibility: undefined, order: undefined });
    },
  };
}

const skeletonRowCount = 30;

function moveItem<T>(list: readonly T[], fromIndex: number, toIndex: number): T[] {
  const next = [...list];
  const [removed] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, removed);
  return next;
}

function setDragTransfer(
  dataTransfer: DataTransfer | undefined,
  payload: string,
) {
  if (!dataTransfer) return;
  dataTransfer.effectAllowed = "move";
  dataTransfer.setData("text/plain", payload);
}

function setDropEffect(dataTransfer: DataTransfer | undefined) {
  if (!dataTransfer) return;
  dataTransfer.dropEffect = "move";
}

function TableSkeleton({ columns }: { columns?: TableSkeletonColumn[] }) {
  if (!columns || columns.length === 0) {
    return (
      <>
        {Array.from({ length: skeletonRowCount }).map((_, i) => (
          <TableRow key={i}>
            <TableCell className="h-(--grid-row-h) py-0 pl-6 text-left">
              <Skeleton className="h-4 w-full max-w-48" />
            </TableCell>
          </TableRow>
        ))}
      </>
    );
  }

  return (
    <>
      {Array.from({ length: skeletonRowCount }).map((_, i) => (
        <TableRow key={i}>
          {columns.map((col) => (
            <TableCell
              key={col.id}
              className={clsx(
                col.isFirst ? "pl-6" : "pl-2",
                "h-(--grid-row-h) overflow-hidden py-0",
              )}
            >
              <Skeleton className="h-4 w-full" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

function FileTableInner<T extends RowData>(
  {
    data,
    columns,
    defaultColumnOrder,
    layoutKey,
    isLoading,
    getRowId,
    sort,
    onSort,
    dndId = "file-table-dnd",
    children,
    skeleton,
    onKeyDown,
    ariaLabel = "Data table",
    tabIndex,
    density = "compact",
    stickyFirstColumn = false,
    leadingRowCount = 0,
    cursorIndex,
  }: FileTableProps<T>,
  ref: React.Ref<FileTableHandle>,
) {
  // State rather than a ref so the body re-renders once it exists: React runs
  // the body's layout effects before this element's ref attaches, so a ref
  // would be null when the virtualizer looks for its scroll element.
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );
  const headerRef = useRef<HTMLTableSectionElement>(null);
  const scrollToRowRef = useRef<FileTableScrollToRow | null>(null);
  const [tableLayout, updateTableLayout] = useTableLayout(layoutKey);
  // Explicit memo: the compiler leaves this unmemoized and a new array
  // re-renders every row.
  // Keyed on serialized ids because any layout save re-parses storage and
  // yields new `order` and `visibility` objects.
  const defaultOrderKey = JSON.stringify(defaultColumnOrder);
  const savedOrderKey = tableLayout.order
    ? JSON.stringify(tableLayout.order)
    : null;
  const hiddenKey = hiddenColumnsKey(tableLayout.visibility);
  // Every column, hidden ones included, so a reorder keeps a hidden column's
  // place.
  const allColumnOrder = useMemo(
    () =>
      applyColumnOrder(
        JSON.parse(defaultOrderKey) as string[],
        savedOrderKey === null
          ? undefined
          : (JSON.parse(savedOrderKey) as string[]),
      ),
    [defaultOrderKey, savedOrderKey],
  );
  const columnVisibility = useMemo(
    () =>
      Object.fromEntries(
        (JSON.parse(hiddenKey) as string[]).map((id) => [id, false]),
      ),
    [hiddenKey],
  );
  // The visible columns: what the header, the body cells (`orderedCells`) and
  // the skeleton draw.
  const columnOrder = useMemo(
    () => allColumnOrder.filter((id) => !(id in columnVisibility)),
    [allColumnOrder, columnVisibility],
  );
  const setColumnOrder = (next: string[]) => {
    updateTableLayout({
      order: sameOrder(next, defaultColumnOrder) ? undefined : next,
    });
  };
  const [liveColumnSizing, setLiveColumnSizing] = useState<
    Record<string, number>
  >({});
  const columnSizing = { ...tableLayout.widths, ...liveColumnSizing };
  // Pointer drags bypass the TanStack sizing state, which only receives
  // keyboard steps and double-click resets; getSize() clamps those to
  // minSize/maxSize.
  const [pointerResize, setPointerResize] = useState<{
    columnId: string;
    widths?: Record<string, number>;
    settings?: Record<string, number>;
  } | null>(null);
  const pendingWidthCommitRef = useRef({
    resized: new Set<string>(),
    reset: new Set<string>(),
  });

  useImperativeHandle(ref, () => ({
    focus: () => scrollElement?.focus(),
    scrollToRow: (index) => scrollToRowRef.current?.(index),
  }));

  const table = useTable({
    features: fileTableFeatures,
    data,
    columns,
    defaultColumn: {
      minSize: 40,
      maxSize: 1000,
    },
    state: {
      columnOrder: allColumnOrder,
      columnSizing,
      columnVisibility,
    },
    onColumnOrderChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(allColumnOrder) : updater;
      setColumnOrder(next);
    },
    onColumnSizingChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(columnSizing) : updater;
      const pending = pendingWidthCommitRef.current;
      for (const [columnId, width] of Object.entries(next)) {
        if (columnSizing[columnId] !== width) {
          pending.resized.add(columnId);
          pending.reset.delete(columnId);
        }
      }
      for (const columnId of Object.keys(columnSizing)) {
        if (!Object.hasOwn(next, columnId)) {
          pending.reset.add(columnId);
          pending.resized.delete(columnId);
        }
      }
      setLiveColumnSizing(next);
    },
    getRowId,
    enableColumnResizing: true,
  });

  const reorderInstructionsId = useId();
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  // Positions count the visible columns, the ones the user sees.
  const announceColumnMove = (columnId: string, visibleIndex: number) => {
    const label = getColumnLabel(
      table.getColumn(columnId)?.columnDef.header,
      columnId,
    );
    setReorderAnnouncement(
      `Moved ${label} column to position ${String(visibleIndex + 1)} of ${String(columnOrder.length)}.`,
    );
  };

  // Moves a column to another's place among all the columns, so the hidden
  // ones keep theirs.
  const moveColumn = (columnId: string, targetColumnId: string) => {
    const oldIndex = allColumnOrder.indexOf(columnId);
    const newIndex = allColumnOrder.indexOf(targetColumnId);
    if (oldIndex === -1 || newIndex === -1) return false;
    setColumnOrder(moveItem(allColumnOrder, oldIndex, newIndex));
    return true;
  };

  const handleColumnDragStart = (
    columnId: string,
    event: React.DragEvent<HTMLElement>,
  ) => {
    if (pointerResize !== null) {
      event.preventDefault();
      return;
    }
    setDraggedColumn(columnId);
    setDragTransfer(event.dataTransfer, `${dndId}:${columnId}`);
  };

  const handleColumnDragOver = (
    columnId: string,
    event: React.DragEvent<HTMLElement>,
  ) => {
    if (draggedColumn === null) return;
    event.preventDefault();
    setDropEffect(event.dataTransfer);
    if (dragOverColumn !== columnId) {
      setDragOverColumn(columnId);
    }
  };

  const handleColumnDragLeave = (
    columnId: string,
    event: React.DragEvent<HTMLElement>,
  ) => {
    if (
      dragOverColumn === columnId &&
      !event.currentTarget.contains(event.relatedTarget as Node | null)
    ) {
      setDragOverColumn(null);
    }
  };

  const handleColumnDrop = (
    targetColumnId: string,
    event: React.DragEvent<HTMLElement>,
  ) => {
    event.preventDefault();
    const sourceColumnId = draggedColumn;
    setDraggedColumn(null);
    setDragOverColumn(null);
    if (sourceColumnId === null || sourceColumnId === targetColumnId) return;
    if (moveColumn(sourceColumnId, targetColumnId)) {
      announceColumnMove(sourceColumnId, columnOrder.indexOf(targetColumnId));
    }
  };

  const handleColumnDragEnd = () => {
    setDraggedColumn(null);
    setDragOverColumn(null);
  };

  // One step past the next visible column, whatever hidden ones lie between.
  const handleKeyboardReorder = (columnId: string, delta: -1 | 1) => {
    const oldIndex = columnOrder.indexOf(columnId);
    const newIndex = oldIndex + delta;
    if (oldIndex === -1 || newIndex < 0 || newIndex >= columnOrder.length) {
      return;
    }
    if (moveColumn(columnId, columnOrder[newIndex])) {
      announceColumnMove(columnId, newIndex);
    }
  };

  useEffect(() => {
    const { resized, reset } = pendingWidthCommitRef.current;
    if (resized.size === 0 && reset.size === 0) return;
    const resizedIds = [...resized];
    const resetIds = [...reset];
    resized.clear();
    reset.clear();
    updateTableLayout((current) => {
      const widths: Record<string, number> = { ...current.widths };
      for (const columnId of resizedIds) {
        const column = table.getColumn(columnId);
        if (column) widths[columnId] = Math.round(column.getSize());
      }
      for (const columnId of resetIds) Reflect.deleteProperty(widths, columnId);
      return { widths: Object.keys(widths).length > 0 ? widths : undefined };
    });
    setLiveColumnSizing({});
    // liveColumnSizing is not read here, but every resize and reset replaces
    // it, so it is what re-runs this.
  }, [
    liveColumnSizing,
    tableLayout.widths,
    table,
    updateTableLayout,
  ]);

  // The cursor as of the last commit, for the frame after an arrow key.
  const cursorIndexRef = useRef(cursorIndex);
  useLayoutEffect(() => {
    cursorIndexRef.current = cursorIndex;
  });

  // Computed after the hooks above: the React Compiler does not cache a value
  // whose computation spans a hook call.
  const columnSizes: FileTableColumnSizes = Object.fromEntries(
    table.getAllFlatColumns().map((col) => [col.id, col.getSize()]),
  );

  // Only columns the browser lays out take part: `hidden md:table-cell` hides
  // Owner, Created and Type on narrow screens, and those keep their saved
  // widths.
  const startPointerResize = (
    columnId: string,
    event: React.PointerEvent<HTMLElement>,
  ) => {
    const rendered = new Set(
      [
        ...(scrollElement?.querySelectorAll<HTMLElement>("th[data-column-id]") ??
          []),
      ]
        .filter((cell) => getComputedStyle(cell).display !== "none")
        .map((cell) => cell.dataset.columnId),
    );
    const leafColumns = table
      .getVisibleLeafColumns()
      .filter((column) => rendered.has(column.id));
    const index = leafColumns.findIndex((column) => column.id === columnId);
    if (index === -1) return;
    const start: ColumnResizeStart = {
      columnIds: leafColumns.map((column) => column.id),
      sizes: leafColumns.map((column) => column.getSize()),
      minSizes: leafColumns.map((column) => column.columnDef.minSize ?? 40),
      maxSizes: leafColumns.map((column) => column.columnDef.maxSize ?? 1000),
      index,
      containerWidth: scrollElement?.clientWidth ?? 0,
    };
    const startX = event.clientX;
    let settings: Record<string, number> = {};
    const started = followPointer(event, {
      onMove: (clientX) => {
        const next = resizeColumns(start, clientX - startX);
        settings = next.settings;
        setPointerResize({
          columnId,
          widths: Object.fromEntries(
            start.columnIds.map((id, i) => [id, next.widths[i]]),
          ),
          settings: Object.fromEntries(
            start.columnIds.map((id, i) => [id, settings[id] ?? start.sizes[i]]),
          ),
        });
      },
      onEnd: (released) => {
        if (released && Object.keys(settings).length > 0) {
          const committed = settings;
          updateTableLayout((current) => ({
            widths: { ...current.widths, ...committed },
          }));
        }
        setPointerResize(null);
      },
    });
    if (started) setPointerResize({ columnId });
  };

  // Separate values so the body context keeps its identity through a resize
  // (`table` changes on every state update).
  const rows = table.getRowModel().rows;
  const colSpan = columnOrder.length;
  const bodyContext = useMemo(
    () => ({ rows, columnOrder, colSpan }),
    [rows, columnOrder, colSpan],
  );

  const skeletonColumns: TableSkeletonColumn[] = columnOrder.map(
    (id, index) => ({
      id,
      isFirst: index === 0,
    }),
  );
  const stickyColumnId = stickyFirstColumn ? columnOrder.at(0) : undefined;

  // The owner moves its cursor in `onKeyDown`; by the next frame that render
  // has committed, so the row scrolled to is the cursor's new one.
  const wrappedKeyDown = (e: React.KeyboardEvent) => {
    onKeyDown?.(e);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      requestAnimationFrame(() => {
        const index = cursorIndexRef.current;
        if (index !== undefined) scrollToRowRef.current?.(index);
      });
    }
  };

  return (
    <div
      ref={setScrollElement}
      role="region"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      className={cn(
        "scrollbar-themed h-full min-h-0 overflow-auto rounded-md border outline-none",
        // A drag outruns its handle when the column stops at its minimum or
        // maximum width, so the resize cursor stays until release.
        pointerResize && "cursor-col-resize select-none **:cursor-col-resize",
      )}
      style={
        {
          "--grid-row-h": `${String(gridRowHeightPx[density])}px`,
        } as CSSProperties
      }
      onKeyDown={wrappedKeyDown}
    >
      <p id={reorderInstructionsId} className="sr-only">
        Use Left and Right arrow keys to reorder columns.
      </p>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {reorderAnnouncement}
      </div>
      {/* No min-w-max: Chrome gives a fixed-layout table with a percentage
          width a near-infinite max-content width. */}
      <div className="relative" data-dnd-id={dndId}>
        <Table disableScrollWrapper className="table-fixed">
          <TableHeader
            ref={headerRef}
            variant="grid"
            className="sticky top-0 z-20"
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const columnId = header.column.id;
                  const draggedIndex =
                    draggedColumn === null
                      ? -1
                      : columnOrder.indexOf(draggedColumn);
                  const targetIndex = columnOrder.indexOf(columnId);
                  const dropEdge =
                    dragOverColumn === columnId &&
                    draggedColumn !== null &&
                    draggedColumn !== columnId &&
                    draggedIndex !== -1 &&
                    targetIndex !== -1
                      ? draggedIndex > targetIndex
                        ? "left"
                        : "right"
                      : null;
                  return (
                    <DraggableTableHeader
                      key={header.id}
                      header={header}
                      size={
                        pointerResize?.widths?.[columnId] ??
                        columnSizes[columnId]
                      }
                      widthSetting={
                        pointerResize?.settings?.[columnId] ??
                        columnSizes[columnId]
                      }
                      isResizing={pointerResize?.columnId === columnId}
                      sticky={columnId === stickyColumnId}
                      isDragging={draggedColumn === columnId}
                      dropEdge={dropEdge}
                      reorderInstructionsId={reorderInstructionsId}
                      onDragStart={handleColumnDragStart}
                      onDragOver={handleColumnDragOver}
                      onDragLeave={handleColumnDragLeave}
                      onDrop={handleColumnDrop}
                      onDragEnd={handleColumnDragEnd}
                      onKeyboardReorder={handleKeyboardReorder}
                      onResizeStart={startPointerResize}
                      onSort={onSort}
                      sort={sort}
                    />
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              (skeleton ?? <TableSkeleton columns={skeletonColumns} />)
            ) : (
              <FileTableBodyContext.Provider
                value={
                  bodyContext as unknown as FileTableBodyContextValue<
                    Record<string, unknown>
                  >
                }
              >
                <FileTableVirtualBody
                  rows={rows}
                  scrollElement={scrollElement}
                  headerRef={headerRef}
                  density={density}
                  leadingRowCount={leadingRowCount}
                  scrollToRowRef={scrollToRowRef}
                >
                  {children}
                </FileTableVirtualBody>
              </FileTableBodyContext.Provider>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export const FileTable = forwardRef(FileTableInner) as <T extends RowData>(
  props: FileTableProps<T> & { ref?: React.Ref<FileTableHandle> },
) => React.ReactElement;
