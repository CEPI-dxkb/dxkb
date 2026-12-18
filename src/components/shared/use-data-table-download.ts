import { useState } from "react";
import { downloadResourceExport } from "@/components/views/resource-export";
import type {
  DataTableColumn,
  DataTableInstance,
  DataTableProps,
} from "./data-table";

export type DownloadFormat = "csv" | "txt";

interface UseDataTableDownloadOptions {
  table: DataTableInstance;
  columns: DataTableColumn[];
  resource: string;
  selectedIds?: string[];
  isAllPagesSelected: boolean;
  onDownloadAll?: DataTableProps["onDownloadAll"];
  onDownloadSelected?: DataTableProps["onDownloadSelected"];
  onlyVisibleColumns: boolean;
}

export function useDataTableDownload({
  table,
  columns,
  resource,
  selectedIds,
  isAllPagesSelected,
  onDownloadAll,
  onDownloadSelected,
  onlyVisibleColumns,
}: UseDataTableDownloadOptions) {
  const [downloadingButton, setDownloadingButton] = useState<string | null>(
    null,
  );

  const handleDownload = (format: DownloadFormat, onlySelected = false) => {
    setDownloadingButton(`${format}-${onlySelected ? "selected" : "all"}`);
    return downloadDataTable({
      table,
      columns,
      resource,
      selectedIds,
      isAllPagesSelected,
      onDownloadAll,
      onDownloadSelected,
      onlyVisibleColumns,
      format,
      onlySelected,
    })
      .catch((error: unknown) => {
        console.error("Download failed:", error);
      })
      .finally(() => {
        setDownloadingButton(null);
      });
  };

  return { downloadingButton, handleDownload };
}

async function downloadDataTable({
  table,
  columns,
  resource,
  selectedIds,
  isAllPagesSelected,
  onDownloadAll,
  onDownloadSelected,
  onlyVisibleColumns,
  format,
  onlySelected,
}: UseDataTableDownloadOptions & {
  format: DownloadFormat;
  onlySelected: boolean;
}) {
  const allColumns = table.getAllLeafColumns();
  const exportColumns = onlyVisibleColumns
    ? allColumns.filter(
        (column) => column.getIsVisible() && column.id !== "__select__",
      )
    : allColumns.filter((column) => column.id !== "__select__");
  const columnIds = exportColumns.map((column) => column.id);
  const selectedColumns = onlyVisibleColumns ? columnIds : null;

  if (onlySelected && isAllPagesSelected && onDownloadAll) {
    await onDownloadAll(format, selectedColumns);
    return;
  }
  if (!onlySelected && onDownloadAll) {
    await onDownloadAll(format, selectedColumns);
    return;
  }
  if (onlySelected) {
    if (!isAllPagesSelected && (!selectedIds || selectedIds.length === 0))
      return;
    await onDownloadSelected?.(format, selectedIds ?? [], selectedColumns);
    return;
  }

  downloadResourceExport(
    resource,
    table.getPrePaginatedRowModel().rows.map((row) => row.original),
    columns,
    columnIds,
    format,
  );
}
