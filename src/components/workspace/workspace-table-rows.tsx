"use client";

import React from "react";
import { FlexRender, type Row } from "@tanstack/react-table";
import { FolderUp, Users } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { isFolderType } from "@/lib/services/workspace/utils";
import { columnClassMap } from "./workspace-table-columns";
import { orderedCells } from "@/components/shared/file-table-utils";
import {
  useFileTableBody,
  type FileTableFeatures,
} from "@/components/shared/file-table";
import { clsx } from "cn";

interface SpecialRowProps {
  useSelectionMode: boolean;
  isFocused: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
  columnOrder: string[];
}

function SpecialRow({
  useSelectionMode,
  isFocused,
  onClick,
  icon: Icon,
  label,
  columnOrder,
}: SpecialRowProps) {
  const cells = columnOrder.map((id) => ({
    id,
    metaClassName: columnClassMap[id] ?? "",
  }));

  return (
    <TableRow
      className="cursor-pointer"
      selectionIndicator={useSelectionMode}
      data-state={isFocused ? "selected" : undefined}
      onClick={onClick}
      aria-selected={useSelectionMode && isFocused ? true : undefined}
    >
      {cells.map((cell) => {
        const className = clsx(
          cell.id === "name" ? "pl-6" : "pl-2",
          // One row height: FileTable places the data rows below it by it.
          "h-(--grid-row-h) py-0",
          cell.metaClassName,
        );
        return (
          <TableCell key={cell.id} className={className}>
            {cell.id === "name" ? (
              <div className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-highlight" />
                <span className="font-medium text-muted-foreground italic">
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
  return <SpecialRow {...props} icon={Users} label={props.label ?? "View Shared Folders"} />;
}

export function ParentRow(
  props: Omit<SpecialRowProps, "icon">,
) {
  return <SpecialRow {...props} icon={FolderUp} />;
}

interface DataRowProps {
  row: Row<FileTableFeatures, WorkspaceItem>;
  useSelectionMode: boolean;
  isSelected: boolean;
  onSelect?: (
    item: WorkspaceItem,
    modifiers?: { ctrlOrMeta: boolean; shift: boolean },
  ) => void;
  onItemClick: (item: WorkspaceItem) => void;
  onItemDoubleClick?: (item: WorkspaceItem) => void;
}

export function DataRow({
  row,
  useSelectionMode,
  isSelected,
  onSelect,
  onItemClick,
  onItemDoubleClick,
}: DataRowProps) {
  const { columnOrder } = useFileTableBody<WorkspaceItem>();
  const item = row.original;
  const isNavigable = isFolderType(item.type);

  function handleRowMouseDown(e: React.MouseEvent) {
    if (useSelectionMode && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
    }
  }

  function handleRowClick(e: React.MouseEvent) {
    if (useSelectionMode) {
      onSelect?.(item, {
        ctrlOrMeta: e.ctrlKey || e.metaKey,
        shift: e.shiftKey,
      });
    } else if (isNavigable) {
      onItemClick(item);
    }
  }

  function handleRowDoubleClick() {
    if (useSelectionMode && isNavigable) {
      onItemDoubleClick?.(item);
    }
  }

  function handleIconClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target.closest("[data-icon-action]")) return;
    e.stopPropagation();
    if (isNavigable) {
      if (useSelectionMode) {
        onItemDoubleClick?.(item);
      } else {
        onItemClick(item);
      }
    } else if (useSelectionMode) {
      onSelect?.(item, { ctrlOrMeta: e.ctrlKey || e.metaKey, shift: e.shiftKey });
    }
  }

  function handleIconDoubleClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target.closest("[data-icon-action]")) return;
    e.stopPropagation();
  }

  return (
    <TableRow
      key={row.id}
      className={clsx((useSelectionMode || isNavigable) && "cursor-pointer")}
      selectionIndicator={useSelectionMode}
      data-state={isSelected ? "selected" : undefined}
      onMouseDown={handleRowMouseDown}
      onClick={handleRowClick}
      onDoubleClick={handleRowDoubleClick}
      aria-selected={useSelectionMode ? isSelected : undefined}
    >
      {orderedCells(row, columnOrder).map((cell) => {
        // eslint-disable-next-line shadcn/require-static-classes -- column classes come from TanStack column meta, authored as static strings in the column definitions
        const metaCls = cell.column.columnDef.meta?.className;
        const className = clsx(
          cell.column.id === "name" ? "pl-6" : "pl-2",
          // One row height: FileTable's virtualizer places rows by it.
          "h-(--grid-row-h) overflow-hidden py-0",
          metaCls ?? "",
        );
        return (
          <TableCell
            key={cell.id}
            className={className}
            onClick={cell.column.id === "name" ? handleIconClick : undefined}
            onDoubleClick={cell.column.id === "name" ? handleIconDoubleClick : undefined}
          >
            <FlexRender cell={cell} />
          </TableCell>
        );
      })}
    </TableRow>
  );
}

interface EmptyRowProps {
  colSpan: number;
}

export function EmptyRow({ colSpan }: EmptyRowProps) {
  return (
    <TableRow>
      <TableCell
        colSpan={colSpan}
        className="py-12 pl-6 text-center"
      >
        <span className="text-muted-foreground">This folder is empty</span>
      </TableCell>
    </TableRow>
  );
}
