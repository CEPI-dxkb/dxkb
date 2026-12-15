"use client";

import {
  memo,
  type ElementType,
  type MouseEvent,
  type ReactNode,
} from "react";
import { FlexRender, type Row } from "@tanstack/react-table";
import { FolderUp, Users } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { GridSelectCheckbox } from "@/components/shared/grid/grid-select-checkbox";
import { WorkspaceTypeChip } from "./workspace-type-chip";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { gridRowAttributes } from "@/lib/grid/row-attributes";
import { isFolderType } from "@/lib/services/workspace/utils";
import {
  columnClassMap,
  workspaceSelectColumnId,
} from "./workspace-table-columns";
import { orderedCells } from "@/components/shared/file-table-utils";
import type { FileTableFeatures } from "@/components/shared/file-table";
import { clsx } from "cn";

export interface SelectionModifiers {
  ctrlOrMeta: boolean;
  shift: boolean;
  /** Where a Shift range starts when there is no anchor (the keyboard cursor). */
  fallbackAnchorPath?: string | null;
}

/** The select column's cell: pinned to the left edge, where the cursor's marker sits. */
const selectCellClassName = "sticky left-0 z-1 h-(--grid-row-h) p-0";

interface SpecialRowProps {
  useSelectionMode: boolean;
  /** The keyboard cursor is on this row. */
  isFocused: boolean;
  /** Goes where the row leads: a click, or (selection mode) a double-click or Enter. */
  onOpen: () => void;
  /** Selection mode: a click puts the cursor on the row, leaving the selection as it is. */
  onFocusRow: () => void;
  icon: ElementType;
  label: string;
  columnOrder: string[];
  /** Its place in the whole table, header first (plan §8.1); unset while rows are not indexed. */
  ariaRowIndex: number | undefined;
}

/**
 * The leading ("View All Workspaces") and parent rows: no checkbox, never selected, in the file
 * list's look with a neutral chip and a muted label. In selection mode a click moves the keyboard
 * cursor onto the row (its marker on the select cell, `data-active`), and a double-click or Enter
 * goes there; without it a click goes there.
 */
function SpecialRow({
  useSelectionMode,
  isFocused,
  onOpen,
  onFocusRow,
  icon: Icon,
  label,
  columnOrder,
  ariaRowIndex,
}: SpecialRowProps) {
  // Name can be hidden: the chip and label go in the first visible data column.
  // A column hidden below a breakpoint would leave a narrow screen blank, so it comes last.
  const dataColumns = columnOrder.filter((id) => id !== workspaceSelectColumnId);
  const labelColumnId =
    dataColumns.find(
      (id) => !(columnClassMap[id] ?? "").split(" ").includes("hidden"),
    ) ??
    dataColumns[0];
  const cells = columnOrder.map((id) => ({
    id,
    metaClassName: columnClassMap[id] ?? "",
  }));
  return (
    <TableRow
      variant="files"
      data-active={isFocused ? "true" : undefined}
      aria-rowindex={ariaRowIndex}
      // Never `aria-selected`: the row holds the cursor (its marker and the key model), never
      // the selection, so a screen reader must not call it selected.
      className="cursor-pointer"
      onClick={useSelectionMode ? onFocusRow : onOpen}
      onDoubleClick={useSelectionMode ? onOpen : undefined}
    >
      {cells.map(({ id, metaClassName }) => {
        if (id === workspaceSelectColumnId) {
          return (
            <TableCell
              key={id}
              variant="files-select"
              className={selectCellClassName}
            />
          );
        }
        const className = clsx(
          // One row height: FileTable places the data rows below it by it.
          "h-(--grid-row-h) overflow-hidden py-0 pl-2",
          metaClassName,
        );
        return (
          <TableCell key={id} variant="files" className={className}>
            {id === labelColumnId ? (
              <div className="flex min-w-0 items-center gap-2">
                <WorkspaceTypeChip icon={Icon} />
                <span className="truncate text-grid-muted-foreground">
                  {label}
                </span>
              </div>
            ) : null}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

export function LeadingRow(
  props: Omit<SpecialRowProps, "icon" | "label"> & { label?: string },
) {
  return (
    <SpecialRow
      {...props}
      icon={Users}
      label={props.label ?? "View Shared Folders"}
    />
  );
}

export function ParentRow(props: Omit<SpecialRowProps, "icon">) {
  return <SpecialRow {...props} icon={FolderUp} />;
}

/** What a data row does; `WorkspaceTableBody` keeps one object for its life (latest-ref). */
export interface DataRowHandlers {
  /** Selection mode: a click on the row (the modifiers pick the selection rule). */
  onRowClick: (item: WorkspaceItem, modifiers: SelectionModifiers) => void;
  /** The row checkbox, or the cell around it. */
  onCheck: (item: WorkspaceItem, shiftKey: boolean) => void;
  /** Selection mode: a double-click, or a click on a folder's icon. */
  onOpen: (item: WorkspaceItem) => void;
  /** Without selection mode: a click on a folder goes into it. */
  onNavigate: (item: WorkspaceItem) => void;
}

interface DataRowProps {
  row: Row<FileTableFeatures, WorkspaceItem>;
  /** The row's place in the list (`data-parity`; the files look draws no stripe). */
  index: number;
  /** Its place in the whole table, header first (plan §8.1); unset while rows are not indexed. */
  ariaRowIndex: number | undefined;
  // See orderedCells: the cells are cached on `row`, which a column reorder does not replace.
  columnOrder: string[];
  /**
   * The table's column definitions, compared only: the Name cell's icon reads the favorites and
   * the member counts through them, and a new set keeps `row` while it changes the cells.
   */
  columns: unknown;
  useSelectionMode: boolean;
  isSelected: boolean;
  /** The keyboard cursor is on this row (the marker on its checkbox cell). */
  isActive: boolean;
  handlers: DataRowHandlers;
}

/**
 * A row redraws only when its row, its place, its selection, the cursor on it, the visible
 * columns or their definitions change, so moving the cursor redraws the two rows it leaves and
 * reaches. It ignores `handlers`, which keep their identity and call the latest ones.
 */
function areDataRowPropsEqual(previous: DataRowProps, next: DataRowProps) {
  return (
    previous.row === next.row &&
    previous.index === next.index &&
    previous.ariaRowIndex === next.ariaRowIndex &&
    previous.columnOrder === next.columnOrder &&
    previous.columns === next.columns &&
    previous.useSelectionMode === next.useSelectionMode &&
    previous.isSelected === next.isSelected &&
    previous.isActive === next.isActive
  );
}

/** The event came from a folder's or job result's name link (`useWorkspaceColumns`). */
function isOnNameLink(e: MouseEvent): boolean {
  return (e.target as HTMLElement).closest("[data-name-link]") !== null;
}

export const DataRow = memo(function DataRow({
  row,
  index,
  ariaRowIndex,
  columnOrder,
  useSelectionMode,
  isSelected,
  isActive,
  handlers,
}: DataRowProps) {
  const item = row.original;
  const isNavigable = isFolderType(item.type);

  function handleRowMouseDown(e: MouseEvent<HTMLTableRowElement>) {
    // A modified click picks rows: no text selection, and the table keeps the keyboard. One on
    // the name link is the browser's (a new tab or window).
    if (isOnNameLink(e)) return;
    if (useSelectionMode && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.currentTarget
        .closest<HTMLElement>('[role="region"]')
        ?.focus({ preventScroll: true });
    }
  }

  function handleRowClick(e: MouseEvent) {
    if (useSelectionMode) {
      handlers.onRowClick(item, {
        ctrlOrMeta: e.ctrlKey || e.metaKey,
        shift: e.shiftKey,
      });
    } else if (isNavigable) {
      handlers.onNavigate(item);
    }
  }

  function handleRowDoubleClick() {
    if (useSelectionMode) handlers.onOpen(item);
  }

  /** A folder or a job result: goes into it (in selection mode through the owner's open). */
  function goInto() {
    if (useSelectionMode) handlers.onOpen(item);
    else handlers.onNavigate(item);
  }

  function handleNameCellClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (isOnNameLink(e)) {
      // The row neither selects nor opens for a click on the link. A plain one navigates
      // through the router (the table shows it is busy); a modified one, or another button,
      // is the browser's.
      e.stopPropagation();
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        return;
      }
      e.preventDefault();
      // A double-click's second click (`detail` 2): its first already went in.
      if (e.detail > 1) return;
      goInto();
      return;
    }
    if (!target.closest("[data-icon-action]")) return;
    e.stopPropagation();
    if (isNavigable) {
      // As on the link, a double-click's second click does not go in again.
      if (e.detail <= 1) goInto();
    } else if (useSelectionMode) {
      handlers.onRowClick(item, {
        ctrlOrMeta: e.ctrlKey || e.metaKey,
        shift: e.shiftKey,
      });
    }
  }

  // The first click on the icon or the link went into the item already.
  function handleNameCellDoubleClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    // A file's chip never went anywhere, so its double-click opens the preview.
    if (
      target.closest("[data-name-link]") ||
      (isNavigable && target.closest("[data-icon-action]"))
    ) {
      e.stopPropagation();
    }
  }

  return (
    <TableRow
      variant="files"
      {...gridRowAttributes({ index, selected: isSelected, active: isActive })}
      aria-rowindex={ariaRowIndex}
      aria-selected={useSelectionMode ? isSelected : undefined}
      className={clsx((useSelectionMode || isNavigable) && "cursor-pointer")}
      onMouseDown={handleRowMouseDown}
      onClick={handleRowClick}
      onDoubleClick={handleRowDoubleClick}
    >
      {orderedCells(row, columnOrder).map((cell) => {
        if (cell.column.id === workspaceSelectColumnId) {
          return (
            <TableCell
              key={cell.id}
              variant="files-select"
              className={selectCellClassName}
              // The cell around the box toggles it too, and a double-click there picks rows
              // rather than opening the item.
              onClick={(e) => {
                e.stopPropagation();
                handlers.onCheck(item, e.shiftKey);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
              }}
            >
              <div className="flex items-center justify-center">
                <GridSelectCheckbox
                  label={`Select row ${item.name}`}
                  checked={isSelected}
                  reveal="row"
                  onToggle={(shiftKey) => {
                    handlers.onCheck(item, shiftKey);
                  }}
                />
              </div>
            </TableCell>
          );
        }
        // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
        const metaCls = cell.column.columnDef.meta?.className;
        const className = clsx(
          // One row height: FileTable's virtualizer places rows by it.
          "h-(--grid-row-h) overflow-hidden py-0 pl-2",
          metaCls ?? "",
        );
        const isName = cell.column.id === "name";
        return (
          <TableCell
            key={cell.id}
            variant="files"
            className={className}
            onClick={isName ? handleNameCellClick : undefined}
            onDoubleClick={isName ? handleNameCellDoubleClick : undefined}
          >
            <FlexRender cell={cell} />
          </TableCell>
        );
      })}
    </TableRow>
  );
}, areDataRowPropsEqual);

/**
 * The one body row while no data rows are drawn: an empty folder, a search that matches nothing,
 * or a failed read. It spans the shown columns (FileTable's `colSpan` leaves out the ones a
 * breakpoint hides) and has no checkbox.
 */
export function StateRow({
  colSpan,
  children,
}: {
  colSpan: number;
  children: ReactNode;
}) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-12 pl-6 text-center">
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 whitespace-normal">
          {children}
        </div>
      </TableCell>
    </TableRow>
  );
}
