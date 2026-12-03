import { useId, type CSSProperties } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { VaxpipeProgress } from "@/lib/vaxpipe/gowe-types";

function share(count: number, total: number): string {
  return `${String(total > 0 ? (count / total) * 100 : 0)}%`;
}

/**
 * "2 of 5 workflow steps finished · 1 running · 1 failed", plus skipped when
 * any. A cancelled run (`stopped`) says where it stopped instead: GoWe marks
 * the steps it did not run as skipped, so "finished" would read as all of them.
 */
export function progressCaption(
  progress: VaxpipeProgress,
  stopped = false,
): string {
  if (progress.total === 0) {
    return stopped
      ? "Stopped before any workflow step was reported"
      : "Waiting for the workflow to start…";
  }
  if (stopped) {
    const parts = [
      `Stopped at ${String(progress.completed)} of ${String(progress.total)} workflow steps`,
    ];
    if (progress.failed > 0) parts.push(`${String(progress.failed)} failed`);
    if (progress.skipped > 0) parts.push(`${String(progress.skipped)} skipped`);
    return parts.join(" · ");
  }
  const parts = [
    `${String(progress.finished)} of ${String(progress.total)} workflow steps finished`,
    `${String(progress.running)} running`,
    `${String(progress.failed)} failed`,
  ];
  if (progress.skipped > 0) parts.push(`${String(progress.skipped)} skipped`);
  return parts.join(" · ");
}

/** The progress bar (completed, failed and skipped segments), its caption and the running steps. */
export function RunProgress({
  progress,
  stopped = false,
}: {
  progress: VaxpipeProgress;
  /** The run was cancelled: the bar's value is the steps that completed, not all that finished. */
  stopped?: boolean;
}) {
  const runningLabelId = useId();
  const { total } = progress;
  const known = total > 0;
  const segments = {
    "--seg-completed": share(progress.completed, total),
    "--seg-failed": share(progress.failed, total),
    "--seg-skipped": share(progress.skipped, total),
  } as CSSProperties;

  return (
    <div className="grid gap-2">
      <div
        role="progressbar"
        aria-label="Workflow progress"
        aria-valuemin={known ? 0 : undefined}
        aria-valuemax={known ? total : undefined}
        aria-valuenow={
          known ? (stopped ? progress.completed : progress.finished) : undefined
        }
        aria-valuetext={stopped ? progressCaption(progress, true) : undefined}
        className={cn(
          "flex h-2 overflow-hidden rounded-full bg-muted",
          !known && "animate-pulse",
        )}
        style={segments}
      >
        <div className="h-full w-(--seg-completed) bg-success transition-[width] duration-300" />
        <div className="h-full w-(--seg-failed) bg-destructive transition-[width] duration-300" />
        <div className="h-full w-(--seg-skipped) bg-muted-foreground/40 transition-[width] duration-300" />
      </div>
      <p className="text-sm text-muted-foreground">
        {progressCaption(progress, stopped)}
      </p>
      {progress.runningStepIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span id={runningLabelId} className="text-xs font-medium">
            Now running
          </span>
          <ul
            role="list"
            aria-labelledby={runningLabelId}
            className="flex min-w-0 flex-wrap gap-1"
          >
            {progress.runningStepIds.map((stepId, index) => (
              <li
                // Leaf ids repeat across sub-workflow branches.
                key={`${stepId}-${String(index)}`}
                className="max-w-full truncate rounded-full bg-info/10 px-2 py-0.5 font-mono text-2xs text-info"
                title={stepId}
              >
                {stepId}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RunProgressCard({
  progress,
  stopped = false,
}: {
  progress: VaxpipeProgress;
  stopped?: boolean;
}) {
  return (
    <Card size="sm">
      <CardContent>
        <RunProgress progress={progress} stopped={stopped} />
      </CardContent>
    </Card>
  );
}
