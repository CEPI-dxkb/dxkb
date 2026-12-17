import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Ban,
  Trash2,
} from "lucide-react";
import { CirclePlaySpinner } from "./icons";
import { queuedJobStatuses, runningJobStatuses } from "./status-groups";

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

// The status groups live in the import-free `status-groups.ts`, which the list route shares.
export {
  failedJobStatuses,
  queuedJobStatuses,
  runningJobStatuses,
} from "./status-groups";

export const activeJobStatuses: readonly string[] = [
  ...queuedJobStatuses,
  ...runningJobStatuses,
];

export const outputErrorFallback =
  "The job service did not return this output.";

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

