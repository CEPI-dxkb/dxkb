"use client";

import type { ColumnDef } from "@tanstack/react-table";
import type { JobListItem } from "@/types/workspace";
import type {
  FileTableFeatures,
  FileTableSort,
} from "@/components/shared/file-table";

/** The checkbox column's id; `defaultJobsColumnOrder` leaves it out, so no layout saves it. */
export const jobsSelectColumnId = "select";

/**
 * Module-level, so every render hands the table the same column definitions. No column reads the
 * sort state. They carry no `cell`: `JobDataRow` draws each cell through `renderJobCell`
 * (`jobs-table-cells.tsx`), from the job and the column id alone, so a row the poll left unchanged
 * can skip its render.
 */
const jobsColumns: ColumnDef<FileTableFeatures, JobListItem>[] = [
  {
    // The row checkbox: FileTable's `selectColumn`, drawn first and never
    // moved, resized or saved. `JobDataRow` draws its cells, so this draws none.
    id: jobsSelectColumnId,
    header: "Select",
    cell: () => null,
    size: 40,
    enableResizing: false,
  },
  {
    id: "status",
    accessorKey: "status",
    header: "Status",
    meta: { className: "", sortField: "status" },
    size: 100,
    enableResizing: true,
  },
  {
    id: "id",
    accessorKey: "id",
    header: "ID",
    meta: { className: "" },
    size: 70,
    enableResizing: true,
  },
  {
    id: "app",
    accessorKey: "app",
    header: "Service",
    meta: { className: "", sortField: "app" },
    size: 160,
    enableResizing: true,
  },
  {
    id: "output_name",
    header: "Output Name",
    meta: { className: "" },
    size: 180,
    enableResizing: true,
  },
  {
    id: "submit_time",
    accessorKey: "submit_time",
    header: "Submit",
    meta: { className: "", sortField: "submit_time" },
    size: 120,
    enableResizing: true,
  },
  {
    id: "start_time",
    accessorKey: "start_time",
    header: "Start",
    meta: { className: "", sortField: "start_time" },
    size: 120,
    enableResizing: true,
  },
  {
    id: "completed_time",
    accessorKey: "completed_time",
    header: "Completed",
    meta: {
      className: "",
      sortField: "completed_time",
    },
    size: 120,
    enableResizing: true,
  },
];

export function useJobsColumns(
  sort: FileTableSort,
  onSortChange: (sort: FileTableSort) => void,
) {
  const handleSort = (field: string) => {
    if (sort.field === field) {
      onSortChange({
        field,
        direction: sort.direction === "asc" ? "desc" : "asc",
      });
    } else {
      onSortChange({ field, direction: "asc" });
    }
  };

  return { columns: jobsColumns, handleSort };
}
