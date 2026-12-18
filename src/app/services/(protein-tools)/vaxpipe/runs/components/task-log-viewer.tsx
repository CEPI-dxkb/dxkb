"use client";

import { CopyTextButton } from "@/components/shared/copy-text-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useVaxpipeTaskLog } from "@/hooks/services/vaxpipe/use-vaxpipe-task-log";
import { cn, formatUserFacingErrorMessage } from "@/lib/utils";
import type { VaxpipeTaskLog } from "@/lib/vaxpipe/gowe-types";

const logErrorFallback = "GoWe did not return this task's log.";

interface TaskLogViewerProps {
  /** The submission that owns the task: the child's for a sub-workflow step. */
  submissionId: string;
  taskId: string | null;
  /** The log is read only once its section is open. */
  open: boolean;
}

function fullLogText(log: VaxpipeTaskLog): string {
  return `stderr:\n${log.stderr}\n\nstdout:\n${log.stdout}`;
}

function LogStream({
  label,
  text,
  truncated,
}: {
  label: string;
  text: string;
  truncated: boolean;
}) {
  return (
    // grid-cols-1 is a minmax(0, 1fr) column: with the default auto column a long line widens the track past the card, and the pre never scrolls.
    <div className="grid grid-cols-1 gap-1">
      <span className="text-xs font-semibold">{label}</span>
      {text ? (
        <div className="rounded-md bg-muted/40 p-2">
          <pre
            tabIndex={0}
            role="group"
            aria-label={`${label} (scrollable)`}
            className="scrollbar-themed max-h-128 overflow-auto font-mono text-3xs leading-relaxed whitespace-pre"
          >
            {text}
          </pre>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">Empty</p>
      )}
      {truncated && (
        <p className="text-2xs text-muted-foreground">
          (output truncated to the last 200 KB)
        </p>
      )}
    </div>
  );
}

/** One task's exit code, stderr and stdout, read when its section opens. */
export function TaskLogViewer({ submissionId, taskId, open }: TaskLogViewerProps) {
  const log = useVaxpipeTaskLog(submissionId, taskId, open);
  const logRetry = useRetryKeepingError(log, `${submissionId}:${taskId ?? ""}`);
  const { data } = log;

  if (taskId === null) {
    return (
      <p className="text-xs text-muted-foreground">
        No task recorded for this step
      </p>
    );
  }

  if (logRetry.error) {
    return (
      <Alert variant="destructive" size="sm">
        <AlertDescription>
          <p>{formatUserFacingErrorMessage(logRetry.error, logErrorFallback)}</p>
          <QueryRetryButton
            retrying={logRetry.retrying}
            onRetry={logRetry.retry}
          />
        </AlertDescription>
      </Alert>
    );
  }

  if (!data) {
    return (
      <div className="grid gap-2" aria-busy="true">
        <span className="sr-only">Loading the log…</span>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const failedExit = data.exitCode !== null && data.exitCode !== 0;
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex w-fit items-center rounded px-1.5 py-0.5 text-2xs font-medium",
            failedExit
              ? "bg-destructive/10 text-destructive"
              : "bg-muted text-muted-foreground",
          )}
        >
          {data.exitCode === null
            ? "No exit code"
            : `Exit code ${String(data.exitCode)}`}
        </span>
        <CopyTextButton text={fullLogText(data)} label="Copy log" />
      </div>
      <LogStream
        label="stderr"
        text={data.stderr}
        truncated={data.stderrTruncated}
      />
      <LogStream
        label="stdout"
        text={data.stdout}
        truncated={data.stdoutTruncated}
      />
    </div>
  );
}
