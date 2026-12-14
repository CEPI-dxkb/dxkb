"use client";

import {
  columnOrderingFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  FlexRender,
  metaHelper,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type CellContext,
  type ColumnDef,
  type PaginationState,
  type ReactTable,
  type Row as TanStackRow,
  type RowSelectionState,
  type SortingState,
  type Table as TanStackTable,
} from "@tanstack/react-table";

import Link from "next/link";
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { getIdField } from "@/constants/resources";
import {
  classifyHref,
  resolveLink,
} from "@/components/detail-panel/metadata-link-policy";
import {
  estimateHeaderWidth,
  formatCellValue,
  headerChromeWidth,
} from "./data-table-utils";
import { formatNumber, type NumberFormat } from "@/lib/number-format";
import { gridRowHeightPx, type GridDensity } from "@/lib/grid/density";
import { gridKeyAction, type GridKeyAction } from "@/lib/grid/keyboard";
import { gridKeyHint } from "@/lib/grid/key-hint";
import { gridRowAttributes } from "@/lib/grid/row-attributes";
import { rangeIds } from "@/lib/grid/selection";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2 } from "lucide-react";

import { Table, TableRow, TableBody, TableCell } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTableControls } from "./data-table-controls";
import { DataTableFooter } from "./data-table-footer";
import { DataTableHeader } from "./data-table-header";
import { GridSelectCheckbox } from "./grid/grid-select-checkbox";
import { resizeColumns, type ColumnResizeStart } from "./column-resize";
import { followPointer } from "./pointer-drag";
import { clsx } from "cn";

export function DataTable(props: DataTableProps) {
  "use no memo";
  const [sizingByKey, setSizingByKey] = useState<
    Record<string, Record<string, number>>
  >({});
  const columnsKey = props.columns
    .map(({ id, label }) => `${id}:${label}`)
    .join("|");
  return (
    <DataTableReset
      key={`${props.resource}:${columnsKey}`}
      props={props}
      sizingByKey={sizingByKey}
      setSizingByKey={setSizingByKey}
    />
  );
}

function DataTableReset({
  props,
  sizingByKey,
  setSizingByKey,
}: {
  props: DataTableProps;
  sizingByKey: Record<string, Record<string, number>>;
  setSizingByKey: React.Dispatch<
    React.SetStateAction<Record<string, Record<string, number>>>
  >;
}) {
  "use no memo";
  return useDataTableContent(props, sizingByKey, setSizingByKey);
}

const skeletonWidthPcts = [60, 80, 50, 75, 90, 45, 70];

const selectColumnId = "__select__";

function columnSizeVariable(index: number) {
  return `--col-size-${String(index)}`;
}

function columnGrowVariable(index: number) {
  return `--col-grow-${String(index)}`;
}

const emptyColumnSizing: Record<string, number> = {};

export type DataTableRow = Record<string, unknown>;

export interface DataTableColumn {
  id: string;
  label: string;
  visible?: boolean;
  sortable?: boolean;
  href?: (row: DataTableRow) => string | undefined;
  fallbackValue?: (row: DataTableRow) => unknown;
  /**
   * What the cell shows in place of the stored value (which sorting, filters
   * and exports keep using); a nullish result leaves the cell to
   * `fallbackValue`, or blank. An array result also feeds the `valueHref`
   * array branch, so return a string. Column auto-sizing
   * (`computeAutoColumnSizes`) still measures the stored value, so a column
   * whose cells are all hidden may be a little wide. It may also return a
   * React element: `formatCellValue` passes it through untouched and the cell
   * renders it (a column's `href` still wraps it in a link).
   */
  displayValue?: (row: DataTableRow) => unknown;
  valueHref?: string;
  /**
   * How a number in this column is written (`fieldNumberFormat`). Display
   * only: sorting and exports keep the stored value, while auto-sizing
   * measures the formatted text the cell shows.
   */
  format?: NumberFormat;
}

interface DataTableMeta {
  idField: string;
  isAllPagesSelected: boolean;
  lastSelectedIdRef: React.RefObject<string | null>;
  /** The owner's anchor (`DataTableProps.anchorRowId`); undefined keeps the table's own. */
  anchorRowId: string | null | undefined;
  onRangeSelect?: (rowId: string) => void;
  onAnchorChange?: (rowId: string) => void;
  /** The owner says it all pages are selected itself (`hideSelectionBanner`). */
  hideAllSelectedCaption: boolean;
  onActiveRowChange?: (id: string | null) => void;
  onAllPagesSelectionChange?: (selected: boolean) => void;
  onGenomeSelect?: (id: string | null) => void;
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  totalItems: number;
}

const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  columnOrderingFeature,
  columnVisibilityFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowSelectionFeature,
  tableMeta: metaHelper<DataTableMeta>(),
});

type DataTableFeatures = typeof dataTableFeatures;
type DataRow = DataTableRow;
export type DataTableInstance = ReactTable<DataTableFeatures, DataRow>;

export type ColumnWidths = Record<string, number>;

export type ColumnSizes = Record<string, { size: string; grow: string }>;

/**
 * Must equal the last cell's `last:mr-2` margin, which leaves this much room
 * after it.
 */
const handleOverhang = 8;

function getTableMeta(table: TanStackTable<DataTableFeatures, DataRow>) {
  const meta = table.options.meta;
  if (!meta) throw new Error("DataTable metadata is required");
  return meta;
}

/** Where a Shift range starts: the owner's anchor when it keeps one, else the last clicked row. */
function selectionAnchor(meta: DataTableMeta) {
  return meta.anchorRowId !== undefined
    ? meta.anchorRowId
    : meta.lastSelectedIdRef.current;
}

function toggleRowSelection(
  row: TanStackRow<DataTableFeatures, DataRow>,
  table: TanStackTable<DataTableFeatures, DataRow>,
  shiftKey: boolean,
) {
  const meta = getTableMeta(table);
  const anchorId = selectionAnchor(meta);

  if (shiftKey && anchorId && anchorId !== row.id) {
    const range = rangeIds(pageRowIds(table), anchorId, row.id);
    if (range.length > 0) {
      table.setRowSelection((previous) => {
        const next = { ...previous };
        for (const id of range) next[id] = true;
        return next;
      });
      meta.onRangeSelect?.(row.id);
      return;
    }
  }

  meta.lastSelectedIdRef.current = row.id;
  meta.onAnchorChange?.(row.id);
  const wasSelected = row.getIsSelected();
  table.setRowSelection((previous) => {
    const next = { ...previous };
    if (wasSelected) Reflect.deleteProperty(next, row.id);
    else next[row.id] = true;
    return next;
  });

  const idValue = row.original[meta.idField] ?? row.original.genome_id ?? null;
  if (wasSelected) {
    meta.onGenomeSelect?.(null);
    meta.onActiveRowChange?.(null);
  } else if (typeof idValue === "string" || typeof idValue === "number") {
    meta.onGenomeSelect?.(String(idValue));
    meta.onActiveRowChange?.(String(idValue));
  }
}

function pageRowIds(table: TanStackTable<DataTableFeatures, DataRow>) {
  return table.getRowModel().rows.map((row) => row.id);
}

function SelectionCell({
  row,
  table,
  selected,
}: CellContext<DataTableFeatures, DataRow> & { selected: boolean }) {
  return (
    <div className="flex size-full items-center justify-center">
      <GridSelectCheckbox
        label={`Select row ${row.id}`}
        checked={selected}
        onToggle={(shiftKey) => {
          const current = currentRow(table, row.id);
          if (current) toggleRowSelection(current, table, shiftKey);
        }}
      />
    </div>
  );
}

function SelectionHeader({
  table,
}: {
  table: TanStackTable<DataTableFeatures, DataRow>;
}) {
  // The header context passes the core table, which useTable creates once;
  // compiled, the checkbox would never leave its first state, so this opts out
  // like DataTableHeader.
  "use no memo";
  const meta = getTableMeta(table);
  const allPageRowsSelected = table.getIsAllPageRowsSelected();
  const somePageRowsSelected = table.getIsSomePageRowsSelected();
  const isChecked = meta.isAllPagesSelected || allPageRowsSelected;
  const isIndeterminate =
    !meta.isAllPagesSelected && somePageRowsSelected && !allPageRowsSelected;
  const selectionLabel = meta.isAllPagesSelected
    ? "Deselect all results"
    : allPageRowsSelected
      ? "Deselect all rows on this page"
      : "Select all rows on this page";

  return (
    <div className="relative flex size-full items-center justify-center">
      <GridSelectCheckbox
        label={selectionLabel}
        checked={isChecked}
        indeterminate={isIndeterminate}
        onToggle={() => {
          if (meta.isAllPagesSelected) {
            meta.onAllPagesSelectionChange?.(false);
            table.toggleAllRowsSelected(false);
            if (meta.onRowSelectionChange) {
              meta.onRowSelectionChange({});
            } else {
              table.setRowSelection({});
            }
          } else {
            table.toggleAllRowsSelected(!allPageRowsSelected);
          }
        }}
      />
      {meta.isAllPagesSelected && !meta.hideAllSelectedCaption && (
        <div className="absolute -bottom-5 left-1/2 z-50 -translate-x-1/2 transform text-3xs whitespace-nowrap text-info">
          All {meta.totalItems} selected
        </div>
      )}
    </div>
  );
}

function TableValueLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  const classification = classifyHref(href);
  const stopRowNavigation = (event: React.MouseEvent) => {
    event.stopPropagation();
  };
  if (classification === "external") {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={stopRowNavigation}
      >
        {children}
      </a>
    );
  }
  if (classification === "internal") {
    return (
      <Link
        href={href}
        prefetch={false}
        className={className}
        onClick={stopRowNavigation}
      >
        {children}
      </Link>
    );
  }
  return null;
}

function createColumnDefs(columns: DataTableColumn[]) {
  const definitions: ColumnDef<DataTableFeatures, DataRow>[] = [
    {
      id: selectColumnId,
      header: ({ table }) => <SelectionHeader table={table} />,
      cell: (context) => (
        <SelectionCell {...context} selected={context.row.getIsSelected()} />
      ),
      enableResizing: false,
      size: 32,
    },
  ];

  for (const column of columns) {
    definitions.push({
      accessorKey: column.id,
      header: column.label,
      cell: (info: CellContext<DataTableFeatures, DataRow>) => {
        const cellValue = column.displayValue
          ? column.displayValue(info.row.original)
          : info.getValue();
        const shownValue =
          cellValue ?? column.fallbackValue?.(info.row.original);
        const value = formatCellValue(shownValue, column.format);
        const href = column.href?.(info.row.original);
        const valueHref = column.valueHref;
        if (valueHref && Array.isArray(cellValue)) {
          return (
            <span className="flex min-w-0 scrollbar-none gap-x-2 overflow-x-auto whitespace-nowrap">
              {[...new Set(cellValue.map(String))].map((itemValue) => {
                const itemHref = resolveLink(
                  valueHref,
                  { ...info.row.original, [column.id]: itemValue },
                  column.id,
                );
                return itemHref ? (
                  <TableValueLink
                    key={itemValue}
                    href={itemHref}
                    className="shrink-0 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {itemValue}
                  </TableValueLink>
                ) : (
                  <span key={itemValue} className="shrink-0">
                    {itemValue}
                  </span>
                );
              })}
            </span>
          );
        }
        // A cross-field template (`/feature/{feature_id_a}`) resolves without
        // the cell's own value, so an empty cell would render an invisible,
        // nameless anchor; keep it plain text.
        const isEmptyValue =
          value === undefined || value === null || value === "";
        const scalarValueHref =
          valueHref && !isEmptyValue
            ? resolveLink(
                valueHref,
                { ...info.row.original, [column.id]: shownValue },
                column.id,
              )
            : undefined;
        const cellHref = scalarValueHref ?? href;
        return cellHref && classifyHref(cellHref) !== "unsafe" ? (
          <TableValueLink
            href={cellHref}
            className="truncate underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {value as React.ReactNode}
          </TableValueLink>
        ) : (
          (value as React.ReactNode)
        );
      },
      size: estimateHeaderWidth(column.label),
      enableResizing: true,
      enableSorting: column.sortable !== false,
      sortFn: (
        rowA: TanStackRow<DataTableFeatures, DataRow>,
        rowB: TanStackRow<DataTableFeatures, DataRow>,
        columnId: string,
      ) => {
        const a = rowA.getValue<unknown>(columnId);
        const b = rowB.getValue<unknown>(columnId);
        const aIsEmpty = a === undefined || a === null || a === "";
        const bIsEmpty = b === undefined || b === null || b === "";
        if (aIsEmpty && bIsEmpty) return 0;
        if (aIsEmpty) return 1;
        if (bIsEmpty) return -1;
        return a > b ? 1 : a < b ? -1 : 0;
      },
    });
  }

  return definitions;
}

export interface DataTableProps {
  id: string;
  data: DataTableRow[];
  columns: DataTableColumn[];
  totalItems: number;
  resource: string;
  idField?: string;
  errorMessage?: string;
  emptyMessage?: string;
  /** Drawn after `emptyMessage` in the empty row, never under an error (a collection's "Clear filters"). */
  emptyAction?: ReactNode;
  onSelectionChange?: (rows: Record<string, unknown>[]) => void;
  onGenomeSelect?: (id: string | null) => void;
  selectedIds?: string[];

  pageIndex?: number;
  pageSize?: number;
  onPageChange?: (pageIndex: number) => void;

  sorting?: SortingState;
  onSortingChange?: (newSorting: SortingState) => void;

  columnOrder?: string[];
  onColumnOrderChange?: (order: string[]) => void;

  columnVisibility?: Record<string, boolean>;
  onColumnVisibilityChange?: (newVis: Record<string, boolean>) => void;

  /**
   * Saved widths must arrive before the first non-empty `data`, since columns
   * are measured once per data set.
   */
  savedColumnWidths?: Record<string, number>;
  onColumnWidthsCommit?: (widths: Record<string, number>) => void;

  rowSelection?: RowSelectionState;
  onRowSelectionChange?: (selection: RowSelectionState) => void;

  /**
   * Offer "Select all N results across all pages" once a page is fully
   * selected; turn off when the owner holds every row.
   */
  crossPageSelection?: boolean;
  isAllPagesSelected?: boolean;
  onAllPagesSelectionChange?: (selected: boolean) => void;
  totalSelectedCount?: number;

  onDownloadAll?: (
    format: "csv" | "txt",
    visibleColumns: string[] | null,
  ) => void | Promise<void>;
  onDownloadSelected?: (
    format: "csv" | "txt",
    selectedIds: string[],
    visibleColumns: string[] | null,
  ) => void | Promise<void>;
  showExportControls?: boolean;
  hideColumnControls?: boolean;
  scrollRegionLabel?: string;
  isLoading?: boolean;
  /**
   * Rows from a previous query stay on screen, dimmed and busy, under a loading
   * notice; `isLoading` wins.
   */
  isRefreshing?: boolean;

  onActiveRowChange?: (id: string | null) => void;

  /** Row height; the owner reads the preference (`useGridDensity`). Default compact. */
  density?: GridDensity;
  /** The keyboard cursor's row, drawn with the active-row marker. */
  cursorRowId?: string | null;
  /**
   * The grid keys pressed on the scroll region (`gridKeyAction`), with the
   * cursor; the table stops their default action and leaves the rest to the
   * owner. Set, the region is described by the keys, and the table carries
   * `aria-rowcount` (`totalItems` plus the header row) and each drawn row its
   * `aria-rowindex` in the full result set (`pageIndex * pageSize` + its
   * place + the header), since only a window of one page is in the DOM.
   */
  onKeyAction?: (action: GridKeyAction, cursorRowId: string | null) => void;
  /** Scrolls a row (by page index) into view. */
  onVirtualizerReady?: (api: VirtualizerApi) => void;
  /** For an owner that draws its own footer. */
  hideFooter?: boolean;
  /**
   * For an owner that offers "Select all N" itself: no banner over the table and
   * no "All N selected" caption under the header checkbox.
   */
  hideSelectionBanner?: boolean;
  /**
   * The owner's Shift-range anchor, shared with its keyboard cursor: set, a
   * Shift-click ranges from it rather than from the last clicked row, and null
   * means none. Unset, the table keeps its own anchor.
   */
  anchorRowId?: string | null;
  /**
   * A Shift-click (on a row or its checkbox) ranged to this row from the
   * anchor; an owner with a cursor moves it there and keeps the anchor.
   */
  onRangeSelect?: (rowId: string) => void;
  /**
   * A plain or Ctrl/⌘ click on a row, or a checkbox toggle (an uncheck
   * included), made this row where the next Shift range starts; an owner that
   * keeps `anchorRowId` moves it (and its cursor) here.
   */
  onAnchorChange?: (rowId: string) => void;
  /** Pins the first visible data column beside the select column. */
  stickyFirstColumn?: boolean;
  /** For an owner that draws the frame (a `GridCard`): no border or rounding of its own. */
  bare?: boolean;
}

export interface VirtualizerApi {
  scrollToIndex: (index: number) => void;
}

function useDataTableContent(
  {
    id: _id,
    data,
    columns,
    totalItems,
    resource,
    idField: explicitIdField,
    errorMessage,
    emptyMessage,
    emptyAction,
    onSelectionChange,
    onGenomeSelect,
    selectedIds,
    pageIndex,
    pageSize,
    onPageChange,
    sorting: controlledSorting,
    onSortingChange,
    columnOrder,
    onColumnOrderChange,
    columnVisibility: controlledVisibility,
    onColumnVisibilityChange: onColumnVisibilityChangeProp,
    savedColumnWidths,
    onColumnWidthsCommit,
    rowSelection: controlledRowSelection,
    onRowSelectionChange,
    crossPageSelection = true,
    isAllPagesSelected = false,
    onAllPagesSelectionChange,
    totalSelectedCount,
    onDownloadAll,
    onDownloadSelected,
    showExportControls = true,
    hideColumnControls = false,
    scrollRegionLabel,
    isLoading = false,
    isRefreshing = false,
    onActiveRowChange,
    density = "compact",
    cursorRowId = null,
    onKeyAction,
    onVirtualizerReady,
    hideFooter = false,
    hideSelectionBanner = false,
    stickyFirstColumn = false,
    bare = false,
    anchorRowId,
    onRangeSelect,
    onAnchorChange,
  }: DataTableProps,
  sizingByKey: Record<string, Record<string, number>>,
  setSizingByKey: React.Dispatch<
    React.SetStateAction<Record<string, Record<string, number>>>
  >,
) {
  "use no memo";

  // Column sizing is kept per resource+columns: gating on the key means shared
  // column IDs never inherit another resource's widths, and a revisited tab
  // reuses its own.
  const sizingKey = `${resource}:${columns.map((c) => c.id).join(",")}`;
  const [internalColumnVisibility, setInternalColumnVisibility] = useState<
    Record<string, boolean>
  >({});
  const columnVisibility = controlledVisibility ?? internalColumnVisibility;

  const [internalRowSelection, setInternalRowSelection] =
    useState<RowSelectionState>({});
  const rowSelection =
    controlledRowSelection !== undefined
      ? controlledRowSelection
      : internalRowSelection;

  const [internalPagination, setInternalPagination] = useState<PaginationState>(
    () => ({
      pageIndex: pageIndex ?? 0,
      pageSize: pageSize ?? 200,
    }),
  );
  const pagination = {
    pageIndex: pageIndex ?? internalPagination.pageIndex,
    pageSize: pageSize ?? internalPagination.pageSize,
  };

  const idField = explicitIdField ?? getIdField(resource);

  const lastSelectedIdRef = useRef<string | null>(null);

  // State rather than a ref so the body re-renders once it exists: React runs
  // the body's layout effects before this component's ref attaches, so a ref
  // would be null when the virtualizer looks for its scroll element.
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );

  const initialColumnSizing = savedColumnWidths ?? emptyColumnSizing;
  const activeColumnSizing = sizingByKey[sizingKey] ?? initialColumnSizing;
  const measuredSizingKeysRef = useRef(new Set<string>());
  const pendingWidthCommitRef = useRef(new Set<string>());
  useEffect(() => {
    if (
      measuredSizingKeysRef.current.has(sizingKey) ||
      columns.length === 0 ||
      data.length === 0
    )
      return;
    measuredSizingKeysRef.current.add(sizingKey);
    const autoSizes = computeAutoColumnSizes(columns, data);
    const next: Record<string, number> = {};
    for (const col of columns) {
      next[col.id] =
        savedColumnWidths?.[col.id] ??
        Math.max(estimateHeaderWidth(col.label), autoSizes[col.id] ?? 0);
    }
    setSizingByKey((current) => ({ ...current, [sizingKey]: next }));
  }, [columns, data, sizingKey, savedColumnWidths, setSizingByKey]);

  const [columnDefs] = useState(() => createColumnDefs(columns));

  // Keep this options object a fresh literal per render:
  // DataTableHeader/Controls/Footer are "use no memo" because they key derived
  // values off `table` identity, and memoizing it would freeze them.
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns: columnDefs,
    defaultColumn: {
      minSize: 40,
      maxSize: 1000,
    },
    meta: {
      idField,
      isAllPagesSelected,
      lastSelectedIdRef,
      anchorRowId,
      onRangeSelect,
      onAnchorChange,
      hideAllSelectedCaption: hideSelectionBanner,
      onActiveRowChange,
      onAllPagesSelectionChange,
      onGenomeSelect,
      onRowSelectionChange,
      totalItems,
    } satisfies DataTableMeta,
    state: {
      sorting: controlledSorting ?? [],
      pagination,
      ...(columnOrder !== undefined && { columnOrder }),
      columnVisibility,
      columnSizing: activeColumnSizing,
      rowSelection,
    },
    onRowSelectionChange: (updater) => {
      const newSelection =
        typeof updater === "function" ? updater(rowSelection) : updater;

      if (isAllPagesSelected) {
        onAllPagesSelectionChange?.(false);
      }

      if (onRowSelectionChange) {
        onRowSelectionChange(newSelection);
      } else {
        setInternalRowSelection(newSelection);
      }

      if (onSelectionChange) {
        const selectedRows: Record<string, unknown>[] = [];
        for (const row of table.getRowModel().rows) {
          if (row.id in newSelection) selectedRows.push(row.original);
        }
        onSelectionChange(selectedRows);
      }
    },

    onSortingChange: (updater) => {
      const newSorting =
        typeof updater === "function"
          ? updater(controlledSorting ?? [])
          : updater;

      table.setPageIndex(0);

      onSortingChange?.(newSorting);
    },

    onColumnVisibilityChange: (updater) => {
      const newVis =
        typeof updater === "function" ? updater(columnVisibility) : updater;

      if (controlledVisibility === undefined) {
        setInternalColumnVisibility(newVis);
      }

      if (onColumnVisibilityChangeProp) {
        onColumnVisibilityChangeProp(newVis);
      }

      setSizingByKey((prev) => {
        const base = { ...(prev[sizingKey] ?? {}) };
        table.getAllLeafColumns().forEach((col) => {
          if (!base[col.id]) {
            base[col.id] = col.getSize();
          }
        });
        return { ...prev, [sizingKey]: base };
      });
    },
    onPaginationChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(pagination) : updater;

      setInternalPagination(next);

      onPageChange?.(next.pageIndex);
    },
    onColumnOrderChange: onColumnOrderChange
      ? (updater) => {
          const newOrder =
            typeof updater === "function"
              ? updater(columnOrder ?? [])
              : updater;

          onColumnOrderChange(newOrder);
        }
      : undefined,
    manualPagination: true,
    manualSorting: true,
    pageCount: Math.ceil(totalItems / pagination.pageSize),
    enableColumnResizing: true,
    onColumnSizingChange: (updater) => {
      setSizingByKey((prev) => {
        const base = prev[sizingKey] ?? initialColumnSizing;
        const next = typeof updater === "function" ? updater(base) : updater;
        for (const [columnId, width] of Object.entries(next)) {
          if (base[columnId] !== width) {
            pendingWidthCommitRef.current.add(columnId);
          }
        }
        return { ...prev, [sizingKey]: next };
      });
    },
    enableRowSelection: true,
    enableRowRangeSelection: false,
    enableSortingRemoval: false,
    enableMultiRowSelection: true,
    getRowId: (row) => String(row[idField]),
  });

  const [pointerResize, setPointerResize] = useState<{
    columnId: string;
    widths?: ColumnWidths;
    settings?: ColumnWidths;
  } | null>(null);
  const resizingColumnId = pointerResize?.columnId;

  useEffect(() => {
    if (!onColumnWidthsCommit) return;
    const pending = pendingWidthCommitRef.current;
    if (pending.size === 0) return;
    pendingWidthCommitRef.current = new Set();
    const widths: Record<string, number> = {};
    for (const columnId of pending) {
      const column = table.getColumn(columnId);
      if (column) widths[columnId] = Math.round(column.getSize());
    }
    if (Object.keys(widths).length > 0) onColumnWidthsCommit(widths);
  });

  // The browser does the column stretch, not React: rows are flex rows and a
  // resting resizable cell is `--col-size` wide with a flex-grow of the same
  // setting, so spare room is shared in proportion.
  // Recomputing widths in React cost a ~100 ms commit per frame while the view
  // rail animates.
  // The last cell's `last:mr-2` stops the stretch `handleOverhang` short of the
  // edge, so filling the box exactly does not add a phantom scrollbar.
  const columnSizes: ColumnSizes = {};
  for (const { column } of table.getFlatHeaders()) {
    const dragged = pointerResize?.widths?.[column.id];
    const size = dragged ?? column.getSize();
    columnSizes[column.id] = {
      size: `${String(size)}px`,
      grow: String(dragged === undefined && column.getCanResize() ? size : 0),
    };
  }

  const startPointerResize = (
    columnId: string,
    event: React.PointerEvent<HTMLElement>,
  ) => {
    const leafColumns = table.getVisibleLeafColumns();
    const index = leafColumns.findIndex((column) => column.id === columnId);
    if (index === -1) return;
    const start: ColumnResizeStart = {
      columnIds: leafColumns.map((c) => c.id),
      sizes: leafColumns.map((c) => c.getSize()),
      minSizes: leafColumns.map((c) => c.columnDef.minSize ?? 40),
      maxSizes: leafColumns.map((c) => c.columnDef.maxSize ?? 1000),
      fixed: leafColumns.map((c) => !c.getCanResize()),
      index,
      containerWidth: Math.max(
        0,
        (scrollElement?.clientWidth ?? 0) - handleOverhang,
      ),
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
          setSizingByKey((prev) => ({
            ...prev,
            [sizingKey]: {
              ...(prev[sizingKey] ?? initialColumnSizing),
              ...committed,
            },
          }));
          onColumnWidthsCommit?.(committed);
        }
        setPointerResize(null);
      },
    });
    if (started) setPointerResize({ columnId });
  };

  const rows = table.getRowModel().rows;
  const rowHeight = gridRowHeightPx[density];

  // Plan §8.1: a screen reader announces "row 412 of 4,436" though the body
  // holds one virtualized window of one page. Left out while the skeleton or
  // the empty row stands in for the rows.
  const keyHintId = useId();
  const pageOffset = pagination.pageIndex * pagination.pageSize;
  const indexesRows = onKeyAction !== undefined && !isLoading && rows.length > 0;
  const ariaRowCount = indexesRows
    ? Math.max(totalItems, pageOffset + rows.length) + 1
    : undefined;
  // Row 1 is the header.
  const firstBodyRowIndex = indexesRows ? pageOffset + 2 : undefined;

  // Skeleton row count is an upper bound from window.innerHeight (the
  // container's height is unknown at first render, and overflow-hidden clips
  // the surplus).
  // Reading window during render would break SSR hydration, so start from a
  // fixed fallback and bump it in a mount effect.
  const [skeletonRowCount, setSkeletonRowCount] = useState(30);
  useEffect(() => {
    const update = () => {
      setSkeletonRowCount(Math.ceil(window.innerHeight / rowHeight));
    };
    update();
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
    };
  }, [rowHeight]);

  // Body cells read their widths from the table (`--col-size-<index>`), so a
  // resize restyles them without re-rendering a row. A computed style key is
  // not allowed in `style`, hence the direct write.
  const tableRef = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    writeColumnSizeVariables(tableRef.current, table, columnSizes);
  });

  const stickyColumnId = stickyFirstColumn
    ? table.getVisibleLeafColumns().find((column) => column.id !== selectColumnId)
        ?.id
    : undefined;

  return (
    <div
      className="relative flex min-h-0 w-full flex-1 flex-col items-center overflow-hidden border-0 text-xs"
      style={
        {
          "--grid-row-h": `${String(rowHeight)}px`,
          // A controlled columnVisibility can hide the select column.
          "--select-col-size":
            selectColumnId in columnSizes
              ? columnSizes[selectColumnId].size
              : "0px",
        } as CSSProperties
      }
    >
      {!hideSelectionBanner &&
        crossPageSelection &&
        !isAllPagesSelected &&
        table.getIsAllPageRowsSelected() && (
          <div className="mb-2 flex w-full items-center justify-between border border-info/20 bg-info/5 px-4 py-2">
            <span className="text-info">
              All {data.length} results on this page are selected.
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAllPagesSelectionChange?.(true);
              }}
              className="cursor-pointer font-semibold text-info underline hover:text-foreground"
            >
              Select all {totalItems} results across all pages
            </button>
          </div>
        )}
      {!hideSelectionBanner && crossPageSelection && isAllPagesSelected && (
        <div className="mb-2 w-full border border-info/30 bg-info/10 px-4 py-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-info">
              All {totalItems} results are selected across all pages.
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onAllPagesSelectionChange?.(false);
                table.toggleAllRowsSelected(false);
                if (onRowSelectionChange) {
                  onRowSelectionChange({});
                }
              }}
              className="cursor-pointer text-info underline hover:text-foreground"
            >
              Clear selection
            </button>
          </div>
          <div className="mt-1 text-xs text-info">
            Note: Checkboxes on other pages may not appear checked for
            performance reasons, but all rows are selected.
          </div>
        </div>
      )}
      {!hideColumnControls && (
        <DataTableControls
          table={table}
          resource={resource}
          selectedIds={selectedIds}
          isAllPagesSelected={isAllPagesSelected}
          onDownloadAll={onDownloadAll}
          onDownloadSelected={onDownloadSelected}
          showExportControls={showExportControls}
        />
      )}
      <div
        className={clsx(
          "relative flex min-h-0 w-full flex-1 flex-col overflow-hidden",
          !bare && "rounded border border-border",
        )}
      >
        {isRefreshing && !isLoading && (
          // Not a live region: the owner announces the refresh (see
          // ResourceCollection).
          <div className="pointer-events-none absolute top-12 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            Loading results...
          </div>
        )}
        <div
          className={clsx(
            "relative max-h-full flex-1",
            isLoading ? "overflow-hidden" : "overflow-auto",
            // A drag outruns its handle when the column stops at its minimum or
            // maximum width, so keep the resize cursor until release.
            resizingColumnId &&
              "cursor-col-resize select-none **:cursor-col-resize",
          )}
          ref={setScrollElement}
          role="region"
          // Where Escape from the details panel returns focus (`ActionPanelShell`).
          data-grid-region=""
          aria-label={scrollRegionLabel ?? `${resource} results`}
          aria-describedby={onKeyAction ? keyHintId : undefined}
          aria-busy={isLoading || undefined}
          tabIndex={0}
          onKeyDown={
            onKeyAction
              ? (event) => {
                  const action = gridKeyAction(event);
                  if (!action) return;
                  // Space, the arrows and Home/End would scroll the region.
                  event.preventDefault();
                  onKeyAction(action, cursorRowId);
                }
              : undefined
          }
        >
          <div className="relative min-w-max">
            <Table
              ref={tableRef}
              size="xs"
              className="relative w-full table-auto border-collapse"
              disableScrollWrapper={true}
              aria-rowcount={ariaRowCount}
            >
              <DataTableHeader
                table={table}
                columnSizes={columnSizes}
                rowIndexed={firstBodyRowIndex !== undefined}
                stickyColumnId={stickyColumnId}
                onColumnOrderChange={onColumnOrderChange}
                resizingColumnId={resizingColumnId}
                widthSettings={pointerResize?.settings}
                onResizeStart={startPointerResize}
              />

              <DataTableBody
                table={table}
                columnSizes={columnSizes}
                rows={rows}
                scrollElement={scrollElement}
                idField={idField}
                lastSelectedIdRef={lastSelectedIdRef}
                onGenomeSelect={onGenomeSelect}
                onActiveRowChange={onActiveRowChange}
                errorMessage={errorMessage}
                emptyMessage={emptyMessage}
                emptyAction={emptyAction}
                isLoading={isLoading}
                isRefreshing={isRefreshing}
                skeletonRowCount={skeletonRowCount}
                density={density}
                cursorRowId={cursorRowId}
                stickyColumnId={stickyColumnId}
                firstBodyRowIndex={firstBodyRowIndex}
                onVirtualizerReady={onVirtualizerReady}
              />
            </Table>
          </div>
        </div>
        {onKeyAction && (
          <span id={keyHintId} className="sr-only">
            {gridKeyHint}
          </span>
        )}

        {(!hideFooter || (Boolean(errorMessage) && data.length === 0)) && (
          <DataTableFooter
            table={table}
            resource={resource}
            totalItems={totalItems}
            dataLength={data.length}
            isLoading={isLoading}
            isAllPagesSelected={isAllPagesSelected}
            totalSelectedCount={totalSelectedCount}
            errorMessage={errorMessage}
          />
        )}
      </div>
    </div>
  );
}

interface DataTableBodyProps {
  table: ReactTable<DataTableFeatures, DataRow>;
  columnSizes: ColumnSizes;
  rows: TanStackRow<DataTableFeatures, DataRow>[];
  scrollElement: HTMLDivElement | null;
  idField: string;
  lastSelectedIdRef: React.RefObject<string | null>;
  onGenomeSelect?: (id: string | null) => void;
  onActiveRowChange?: (id: string | null) => void;
  errorMessage?: string;
  emptyMessage?: string;
  emptyAction?: ReactNode;
  isLoading?: boolean;
  isRefreshing?: boolean;
  skeletonRowCount?: number;
  density: GridDensity;
  cursorRowId: string | null;
  stickyColumnId?: string;
  /** The first drawn row's `aria-rowindex`; unset, rows carry none. */
  firstBodyRowIndex?: number;
  onVirtualizerReady?: (api: VirtualizerApi) => void;
}

interface BodyRowLatest {
  table: ReactTable<DataTableFeatures, DataRow>;
  scrollElement: HTMLDivElement | null;
  idField: string;
  lastSelectedIdRef: React.RefObject<string | null>;
  onGenomeSelect?: (id: string | null) => void;
  onActiveRowChange?: (id: string | null) => void;
}

interface BodyRowHandlers {
  onRowClick: (rowId: string, event: React.MouseEvent<HTMLElement>) => void;
  onSelectCellClick: (
    rowId: string,
    event: React.MouseEvent<HTMLElement>,
  ) => void;
  onRowMouseDown: (event: React.MouseEvent<HTMLElement>) => void;
}

function isCheckboxTarget(event: React.MouseEvent<HTMLElement>) {
  return (event.target as HTMLElement).closest('[role="checkbox"]') !== null;
}

const pressFocusableSelector =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]";

function pressFocusTarget(
  event: React.MouseEvent<HTMLElement>,
  scrollElement: HTMLElement | null,
): HTMLElement | null {
  const control = (event.target as Element).closest<HTMLElement>(
    pressFocusableSelector,
  );
  return control && event.currentTarget.contains(control)
    ? control
    : scrollElement;
}

/**
 * A transition can hand the table new data and then suspend, leaving the old
 * rows on screen to be clicked.
 */
function currentRow(
  table: TanStackTable<DataTableFeatures, DataRow>,
  rowId: string,
): TanStackRow<DataTableFeatures, DataRow> | undefined {
  return table.getRowModel().rowsById[rowId];
}

/**
 * Created once per body so memoized rows never re-render for a new handler;
 * they read the live table and row via `latestRef` because a memoized row can
 * hold a stale row object.
 */
function createBodyRowHandlers(
  latestRef: React.RefObject<BodyRowLatest>,
): BodyRowHandlers {
  return {
    // A click from a checkbox is left to the checkbox, which already calls
    // onActiveRowChange/onGenomeSelect.
    onRowClick: (rowId, event) => {
      if (isCheckboxTarget(event)) return;
      const {
        table,
        idField,
        lastSelectedIdRef,
        onGenomeSelect,
        onActiveRowChange,
      } = latestRef.current;
      const row = currentRow(table, rowId);
      if (!row) return;
      const meta = getTableMeta(table);
      const anchorId = selectionAnchor(meta);

      if (event.shiftKey && anchorId) {
        const range = rangeIds(pageRowIds(table), anchorId, rowId);
        if (range.length > 0) {
          const next: RowSelectionState = {};
          for (const rid of range) next[rid] = true;
          table.setRowSelection(next);
          meta.onRangeSelect?.(rowId);
          return;
        }
      }

      lastSelectedIdRef.current = rowId;
      meta.onAnchorChange?.(rowId);

      if (event.ctrlKey || event.metaKey) {
        row.toggleSelected();
      } else {
        table.setRowSelection({ [rowId]: true });
      }

      const idVal = row.original[idField] ?? row.original["genome_id"] ?? null;
      if (
        idVal != null &&
        (typeof idVal === "string" || typeof idVal === "number")
      ) {
        onGenomeSelect?.(String(idVal));
        onActiveRowChange?.(String(idVal));
      }
    },
    onSelectCellClick: (rowId, event) => {
      event.stopPropagation();
      if (isCheckboxTarget(event)) return;
      const { table } = latestRef.current;
      const row = currentRow(table, rowId);
      if (row) toggleRowSelection(row, table, event.shiftKey);
    },
    // Preventing the default stops the press from moving focus, so focus what a
    // plain press would, without scrolling.
    onRowMouseDown: (event) => {
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        event.preventDefault();
        pressFocusTarget(event, latestRef.current.scrollElement)?.focus({
          preventScroll: true,
        });
      }
    },
  };
}

interface DataTableBodyRowProps extends BodyRowHandlers {
  row: TanStackRow<DataTableFeatures, DataRow>;
  rowId: string;
  original: DataRow;
  index: number;
  selected: boolean;
  active: boolean;
  start: number;
  columnSizes: ColumnSizes;
  columnSignature: string;
  stickyColumnId?: string;
  /** Its place in the full result set, header included (plan §8.1). */
  ariaRowIndex?: number;
}

/**
 * A row re-renders only when its data, page index, selection, cursor, position,
 * sticky column, `aria-rowindex` or `columnSignature` changes; it ignores `columnSizes` (a fresh
 * object each render, and only the first paint's fallback widths: the live
 * widths come from the table's variables), the handlers, and `row` (whose
 * output those props already cover).
 */
function areBodyRowPropsEqual(
  previous: DataTableBodyRowProps,
  next: DataTableBodyRowProps,
) {
  return (
    previous.rowId === next.rowId &&
    previous.original === next.original &&
    previous.index === next.index &&
    previous.selected === next.selected &&
    previous.active === next.active &&
    previous.start === next.start &&
    previous.stickyColumnId === next.stickyColumnId &&
    previous.ariaRowIndex === next.ariaRowIndex &&
    previous.columnSignature === next.columnSignature
  );
}

/** The select cell, the sticky first data column, or a plain grid cell. */
function bodyCellKind(columnId: string, stickyColumnId: string | undefined) {
  if (columnId === selectColumnId) return "select";
  return columnId === stickyColumnId ? "sticky" : "plain";
}

const DataTableBodyRow = memo(function DataTableBodyRow({
  row,
  rowId,
  index,
  selected,
  active,
  start,
  columnSizes,
  stickyColumnId,
  ariaRowIndex,
  onRowClick,
  onSelectCellClick,
  onRowMouseDown,
}: DataTableBodyRowProps) {
  // Compiled, row.getVisibleCells() would be cached on `row`, which stays the
  // same object after a column is hidden or reordered.
  "use no memo";
  return (
    <TableRow
      onClick={(event) => {
        onRowClick(rowId, event);
      }}
      onMouseDown={onRowMouseDown}
      style={
        {
          "--row-start": `${String(start)}px`,
        } as CSSProperties
      }
      variant="grid"
      {...gridRowAttributes({ index, selected, active })}
      aria-rowindex={ariaRowIndex}
      className="absolute inset-x-0 flex h-(--grid-row-h) translate-y-(--row-start) cursor-pointer"
    >
      {row.getVisibleCells().map((cell, cellIndex) => {
        const columnId = cell.column.id;
        const kind = bodyCellKind(columnId, stickyColumnId);
        const sorted = cell.column.getIsSorted() !== false;
        return (
          <TableCell
            key={cell.id}
            onClick={
              columnId === selectColumnId
                ? (event) => {
                    onSelectCellClick(rowId, event);
                  }
                : undefined
            }
            // The sticky cells draw the row's fills themselves, opaque, so
            // scrolled cells do not show through; see TableCell `sticky-select`.
            variant={
              kind === "select"
                ? "sticky-select"
                : kind === "sticky"
                  ? "sticky-first"
                  : "grid"
            }
            data-sorted={kind !== "select" && sorted ? true : undefined}
            className={clsx(
              // No ellipsis: text-overflow has no effect on a flex container,
              // so overflow-hidden is all `truncate` did.
              "flex h-(--grid-row-h) w-(--col-size) min-w-(--col-size) grow-(--col-grow) items-center overflow-hidden last:mr-2",
              kind === "select" && "sticky left-0 z-1 justify-center p-0",
              kind === "sticky" &&
                "sticky left-(--select-col-size,0px) z-1 justify-start p-0.5",
              kind === "plain" && "justify-start p-0.5",
            )}
            style={
              {
                "--col-size": `var(${columnSizeVariable(cellIndex)}, ${columnSizes[columnId].size})`,
                "--col-grow": `var(${columnGrowVariable(cellIndex)}, ${columnSizes[columnId].grow})`,
              } as CSSProperties
            }
          >
            <FlexRender cell={cell} />
          </TableCell>
        );
      })}
    </TableRow>
  );
}, areBodyRowPropsEqual);

/** Sets each visible column's width and grow on the table, in visible order, for the body cells' `var()` reads. */
function writeColumnSizeVariables(
  element: HTMLTableElement | null,
  table: ReactTable<DataTableFeatures, DataRow>,
  columnSizes: ColumnSizes,
) {
  if (!element) return;
  table.getVisibleLeafColumns().forEach((column, index) => {
    const sizes = columnSizes[column.id] as ColumnSizes[string] | undefined;
    if (!sizes) return;
    element.style.setProperty(columnSizeVariable(index), sizes.size);
    element.style.setProperty(columnGrowVariable(index), sizes.grow);
  });
}

function DataTableBody({
  table,
  columnSizes,
  rows,
  scrollElement,
  idField,
  lastSelectedIdRef,
  onGenomeSelect,
  onActiveRowChange,
  errorMessage,
  emptyMessage = "No results",
  emptyAction,
  isLoading = false,
  isRefreshing = false,
  skeletonRowCount = 20,
  density,
  cursorRowId,
  stickyColumnId,
  firstBodyRowIndex,
  onVirtualizerReady,
}: DataTableBodyProps) {
  "use no memo";
  const rowHeight = gridRowHeightPx[density];
  // useFlushSync stays at its default (true): false would defer the render past
  // the scroll frame and flash blank rows on a fast scroll.
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => rowHeight,
    overscan: 10,
    getItemKey: (index) => rows[index]?.id ?? index,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalSize = rowVirtualizer.getTotalSize();

  // `estimateSize` is not among the options virtual-core memoizes its
  // measurements on, so a density change has to drop them itself.
  const measuredDensityRef = useRef(density);
  useLayoutEffect(() => {
    if (measuredDensityRef.current === density) return;
    measuredDensityRef.current = density;
    rowVirtualizer.measure();
  });

  // One API object for the body's life, reading the latest virtualizer.
  const virtualizerRef = useRef(rowVirtualizer);
  useLayoutEffect(() => {
    virtualizerRef.current = rowVirtualizer;
  });
  const [virtualizerApi] = useState<VirtualizerApi>(() => ({
    scrollToIndex: (index) => {
      virtualizerRef.current.scrollToIndex(index, { align: "auto" });
    },
  }));
  useEffect(() => {
    onVirtualizerReady?.(virtualizerApi);
  }, [onVirtualizerReady, virtualizerApi]);

  const latestRef = useRef<BodyRowLatest>({
    table,
    scrollElement,
    idField,
    lastSelectedIdRef,
    onGenomeSelect,
    onActiveRowChange,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      table,
      scrollElement,
      idField,
      lastSelectedIdRef,
      onGenomeSelect,
      onActiveRowChange,
    };
  });
  // Created once: the body is opted out of the compiler, and the memoized rows
  // compare on this identity.
  const [handlers] = useState(() => createBodyRowHandlers(latestRef));

  // The visible columns in order, with their sort; widths are left out, since
  // cells read them from the table's variables. Built from the leaf columns
  // because integer-like column ids ("1", "2") iterate in numeric order
  // whatever the header order.
  const columnSignature = table
    .getVisibleLeafColumns()
    .map((column) => `${column.id}:${String(column.getIsSorted())}`)
    .join("|");

  return (
    <TableBody
      aria-busy={isRefreshing && !isLoading ? true : undefined}
      style={{ "--body-height": `${String(totalSize)}px` } as CSSProperties}
      className={clsx(
        "relative z-10 border-collapse",
        // Fill the container while loading so the absolute skeleton rows have a
        // full-height positioning context.
        isLoading ? "h-full" : "h-(--body-height)",
      )}
    >
      {isLoading ? (
        Array.from({ length: skeletonRowCount }, (_, rowIdx) => (
          <TableRow
            key={rowIdx}
            variant="grid"
            {...gridRowAttributes({
              index: rowIdx,
              selected: false,
              active: false,
            })}
            className="absolute top-(--row-top) flex h-(--grid-row-h) w-full"
            style={
              {
                "--row-top": `${String(rowIdx * rowHeight)}px`,
              } as CSSProperties
            }
          >
            {table.getVisibleLeafColumns().map((col, colIdx) => (
              <TableCell
                key={col.id}
                variant="grid"
                className={clsx(
                  "flex h-(--grid-row-h) w-(--col-size) min-w-(--col-size) grow-(--col-grow) items-center last:mr-2",
                  col.id === selectColumnId ? "justify-center p-0" : "p-0.5",
                )}
                style={
                  {
                    "--col-size": columnSizes[col.id].size,
                    "--col-grow": columnSizes[col.id].grow,
                  } as CSSProperties
                }
              >
                {col.id === selectColumnId ? (
                  <Skeleton className="size-3.5 rounded-sm" />
                ) : (
                  <Skeleton
                    className="h-3 w-(--skeleton-width) rounded"
                    style={
                      {
                        "--skeleton-width": `${String(skeletonWidthPcts[(rowIdx * 7 + colIdx) % skeletonWidthPcts.length])}%`,
                      } as CSSProperties
                    }
                  />
                )}
              </TableCell>
            ))}
          </TableRow>
        ))
      ) : rows.length === 0 ? (
        <TableRow className="flex h-(--grid-row-h) w-full items-center">
          <TableCell
            colSpan={table.getVisibleLeafColumns().length}
            className="w-full justify-start p-0.5 text-left"
          >
            {errorMessage ? (
              <span className="text-destructive">{errorMessage}</span>
            ) : (
              <span className="flex items-center gap-2">
                <span className="text-muted-foreground">{emptyMessage}</span>
                {emptyAction}
              </span>
            )}
          </TableCell>
        </TableRow>
      ) : (
        virtualRows.map((virtualRow) => {
          const row = rows[virtualRow.index];
          return (
            <DataTableBodyRow
              key={row.id}
              row={row}
              rowId={row.id}
              original={row.original}
              index={virtualRow.index}
              selected={row.getIsSelected()}
              active={row.id === cursorRowId}
              start={virtualRow.start}
              columnSizes={columnSizes}
              columnSignature={columnSignature}
              stickyColumnId={stickyColumnId}
              ariaRowIndex={
                firstBodyRowIndex === undefined
                  ? undefined
                  : firstBodyRowIndex + virtualRow.index
              }
              onRowClick={handlers.onRowClick}
              onSelectCellClick={handlers.onSelectCellClick}
              onRowMouseDown={handlers.onRowMouseDown}
            />
          );
        })
      )}
    </TableBody>
  );
}

function computeAutoColumnSizes(
  columns: DataTableColumn[],
  data: Record<string, unknown>[],
  maxWidth = 250,
): Record<string, number> {
  if (typeof document === "undefined") return {};
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return {};

  const cellFont = "12px system-ui, sans-serif";
  // Semibold: the sort pill's sorted state, its widest.
  const headerFont = "600 12px system-ui, sans-serif";

  const sizes: Record<string, number> = {};

  // Layout overhead beyond glyph width: the header's sort pill and padding
  // (`headerChromeWidth`), cell px-0.5 = 4px.
  const cellOverhead = 4;

  for (const col of columns) {
    // The whole label on one line: the sort pill truncates, it does not wrap.
    ctx.font = headerFont;
    const effectiveHeaderWidth =
      Math.ceil(ctx.measureText(col.label.trim()).width * 1.1) +
      headerChromeWidth;

    ctx.font = cellFont;
    let effectiveContentWidth = 0;
    for (const row of data) {
      const raw = row[col.id];
      if (raw == null) continue;
      let str: string;
      if (col.format && (typeof raw === "string" || typeof raw === "number")) {
        // Measure what the cell shows ("9,471,553"), not the stored value.
        str = formatNumber(col.format, raw);
      } else if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}T/.test(raw)) {
        const d = new Date(raw);
        str = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getFullYear())}`;
      } else if (
        typeof raw === "string" ||
        typeof raw === "number" ||
        typeof raw === "boolean"
      ) {
        str = String(raw);
      } else {
        continue;
      }
      const w = Math.ceil(ctx.measureText(str).width) + cellOverhead;
      if (w > effectiveContentWidth) effectiveContentWidth = w;
    }

    sizes[col.id] = Math.min(
      Math.max(effectiveHeaderWidth, effectiveContentWidth),
      maxWidth,
    );
  }

  return sizes;
}
