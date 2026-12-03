import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Ban,
  Trash2,
} from "lucide-react";
import { CirclePlaySpinner } from "./icons";

export const statusConfig: Record<
  string,
  { icon: React.ElementType; className: string; label: string }
> = {
  completed: {
    icon: CheckCircle2,
    className: "text-success",
    label: "Completed",
  },
  failed: { icon: XCircle, className: "text-destructive", label: "Failed" },
  error: { icon: AlertCircle, className: "text-destructive", label: "Error" },
  running: {
    icon: CirclePlaySpinner,
    className: "text-accent",
    label: "Running",
  },
  "in-progress": {
    icon: CirclePlaySpinner,
    className: "text-accent",
    label: "Running",
  },
  queued: { icon: Clock, className: "text-muted-foreground", label: "Queued" },
  init: { icon: Clock, className: "text-muted-foreground", label: "Queued" },
  pending: {
    icon: Clock,
    className: "text-muted-foreground",
    label: "Pending",
  },
  cancelled: {
    icon: Ban,
    className: "text-muted-foreground",
    label: "Cancelled",
  },
  deleted: {
    icon: Trash2,
    className: "text-muted-foreground",
    label: "Deleted",
  },
};

export const statusOptions = [
  { value: "all", label: "All Status" },
  { value: "queued", label: "Queued" },
  { value: "running", label: "Running" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
];

/** Waiting to start. Legacy BV-BRC-Web counts `queued + pending + init`. */
export const queuedJobStatuses = ["queued", "pending", "init"] as const;

export const runningJobStatuses = ["running", "in-progress"] as const;

export const failedJobStatuses = ["failed", "error"] as const;

export const activeJobStatuses: readonly string[] = [
  ...queuedJobStatuses,
  ...runningJobStatuses,
];

/** Sum a status-count summary over a group of statuses; a missing key counts 0. */
export function sumStatusCounts(
  summary: Readonly<Record<string, number | undefined>> | undefined,
  statuses: readonly string[],
): number {
  return statuses.reduce((total, s) => total + (summary?.[s] ?? 0), 0);
}

export const pageSizeOptions = [25, 50, 100, 200, 500, 1000] as const;

export const defaultPageSize = 200;

export const defaultJobsColumnOrder = [
  "status",
  "id",
  "app",
  "output_name",
  "submit_time",
  "start_time",
  "completed_time",
];

