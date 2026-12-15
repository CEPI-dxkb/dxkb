"use client";

import type { ColumnDef } from "@tanstack/react-table";
import type { JobListItem, JobStatus } from "@/types/workspace";
import { formatDate } from "@/lib/services/workspace/helpers";
import { statusConfig } from "@/lib/jobs/constants";
import { getOutputName } from "@/lib/jobs/formatting";
import { serviceDisplayName } from "@/lib/services/service-names";
import type {
  FileTableFeatures,
  FileTableSort,
} from "@/components/shared/file-table";

function StatusCell({ status }: { status: JobStatus }) {
  const config = statusConfig[status] ?? statusConfig.pending;
  const Icon = config.icon;
  return (
    <div className="flex items-center gap-1.5">
      <Icon className={`size-3.5 shrink-0 ${config.className}`} />
      <span className="truncate text-xs text-muted-foreground">
        {config.label}
      </span>
    </div>
  );
}

/**
 * Module-level, so every render hands the table the same column definitions. TanStack's `flexRender` mounts each
 * `cell` as a component: columns rebuilt per render (as they were inside `useJobsColumns`, which the React Compiler
 * does not memoize) remount every cell when the first click selects a row, and the browser then never fires the
 * double-click that opens the job. No column reads the sort state.
 */
const jobsColumns: ColumnDef<FileTableFeatures, JobListItem>[] = [
  {
    id: "status",
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusCell status={row.original.status} />,
    meta: { className: "", sortField: "status" },
    size: 100,
    enableResizing: true,
  },
  {
    id: "id",
    accessorKey: "id",
    header: "ID",
    cell: ({ getValue }) => (
      <span
        className="block truncate font-mono text-xs text-muted-foreground"
        title={String(getValue())}
      >
        {String(getValue())}
      </span>
    ),
    meta: { className: "" },
    size: 70,
    enableResizing: true,
  },
  {
    id: "app",
    accessorKey: "app",
    header: "Service",
    cell: ({ row }) => {
      // The tooltip repeats the name, which the narrow column may truncate.
      const name = serviceDisplayName(row.original.app, row.original.parameters);
      return (
        <span className="block truncate font-medium" title={name}>
          {name}
        </span>
      );
    },
    meta: { className: "", sortField: "app" },
    size: 160,
    enableResizing: true,
  },
  {
    id: "output_name",
    header: "Output Name",
    cell: ({ row }) => (
      <span
        className="block truncate text-muted-foreground"
        title={getOutputName(row.original)}
      >
        {getOutputName(row.original)}
      </span>
    ),
    meta: { className: "" },
    size: 180,
    enableResizing: true,
  },
  {
    id: "submit_time",
    accessorKey: "submit_time",
    header: "Submit",
    cell: ({ getValue }) => (
      <span className="block truncate text-muted-foreground">
        {formatDate((getValue() as string | undefined) ?? "")}
      </span>
    ),
    meta: { className: "", sortField: "submit_time" },
    size: 120,
    enableResizing: true,
  },
  {
    id: "start_time",
    accessorKey: "start_time",
    header: "Start",
    cell: ({ getValue }) => (
      <span className="block truncate text-muted-foreground">
        {getValue() ? formatDate(String(getValue())) : "\u2014"}
      </span>
    ),
    meta: { className: "", sortField: "start_time" },
    size: 120,
    enableResizing: true,
  },
  {
    id: "completed_time",
    accessorKey: "completed_time",
    header: "Completed",
    cell: ({ getValue }) => (
      <span className="block truncate text-muted-foreground">
        {getValue() ? formatDate(String(getValue())) : "\u2014"}
      </span>
    ),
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
