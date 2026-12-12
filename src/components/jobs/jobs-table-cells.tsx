import type { ReactNode } from "react";
import type { JobListItem, JobStatus } from "@/types/workspace";
import { formatDate } from "@/lib/services/workspace/helpers";
import { statusConfig } from "@/lib/jobs/constants";
import { getOutputName } from "@/lib/jobs/formatting";
import { serviceDisplayName } from "@/lib/services/service-names";

function StatusCell({ status }: { status: JobStatus }) {
  const config = statusConfig[status] ?? statusConfig.pending;
  const Icon = config.icon;
  return (
    <div className="flex items-center gap-1.5">
      <Icon className={`size-3.5 shrink-0 ${config.className}`} />
      <span className="truncate text-xs text-grid-muted-foreground">
        {config.label}
      </span>
    </div>
  );
}

/** A time column's text: its date, or a dash for a step the job has not reached. */
function TimeCell({ value }: { value: string | undefined }) {
  return (
    <span className="block truncate text-grid-muted-foreground">
      {value ? formatDate(value) : "—"}
    </span>
  );
}

/**
 * A job's cell in one data column (`jobsColumns`' ids), drawn by `JobDataRow`. Secondary text is
 * `grid-muted-foreground`, which keeps 4.5:1 on every grid fill (a selected row's too, where
 * `muted-foreground` falls under it). Its output reads
 * the job and the column alone, so a row whose job object is unchanged draws the same cells, which
 * is what lets the row skip a poll that brought no change. The select column draws its own
 * checkbox, so it and any unknown id draw nothing.
 */
export function renderJobCell(job: JobListItem, columnId: string): ReactNode {
  switch (columnId) {
    case "status":
      return <StatusCell status={job.status} />;
    case "id":
      return (
        <span
          className="block truncate font-mono text-xs text-grid-muted-foreground"
          title={job.id}
        >
          {job.id}
        </span>
      );
    case "app": {
      // The tooltip repeats the name, which the narrow column may truncate.
      const name = serviceDisplayName(job.app, job.parameters);
      return (
        <span className="block truncate font-medium" title={name}>
          {name}
        </span>
      );
    }
    case "output_name": {
      const outputName = getOutputName(job);
      return (
        <span className="block truncate text-grid-muted-foreground" title={outputName}>
          {outputName}
        </span>
      );
    }
    case "submit_time":
      // No dash: a job is always submitted, and a Vaxpipe run GoWe gave no date shows an empty cell.
      return (
        <span className="block truncate text-grid-muted-foreground">
          {formatDate(job.submit_time)}
        </span>
      );
    case "start_time":
      return <TimeCell value={job.start_time} />;
    case "completed_time":
      return <TimeCell value={job.completed_time} />;
    default:
      return null;
  }
}
