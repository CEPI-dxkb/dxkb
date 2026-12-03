"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CloudOff, RotateCw } from "lucide-react";

import { ErrorPanel } from "@/components/errors/error-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useKeptQueryError } from "@/hooks/services/jobs/use-kept-query-error";
import { useVaxpipeRun } from "@/hooks/services/vaxpipe/use-vaxpipe-run";
import { useNow } from "@/hooks/use-now";
import { ApiCallError } from "@/lib/api/types";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { formatRunDuration, runElapsedSeconds } from "@/lib/vaxpipe/format";
import {
  isTerminalRunState,
  type VaxpipeRunSnapshot,
} from "@/lib/vaxpipe/gowe-types";
import { resultsStage } from "@/lib/vaxpipe/results-stage";

import { FailedStepsPanel, failedLeafSteps } from "./failed-steps-panel";
import { ResultsSection } from "./results/results-section";
import { RunHeader } from "./run-header";
import {
  awaitsDelivery,
  formatClockTime,
  vaxpipeRunsPath,
} from "./run-page-utils";
import { RunProgress, RunProgressCard } from "./run-progress-card";
import { RunStepsList } from "./run-steps-list";

const runErrorFallback = "GoWe did not return this run.";

/** A 404 or 403: the run is not there or not the user's. */
function isNotFound(error: unknown): boolean {
  return (
    error instanceof ApiCallError && (error.status === 404 || error.status === 403)
  );
}

function RunPageSkeleton() {
  return (
    <div className="flex flex-col gap-flow" aria-busy="true">
      <span className="sr-only">Loading the run…</span>
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function StepsCard({ steps }: { steps: VaxpipeRunSnapshot["steps"] }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>
          <h2>Workflow steps</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <RunStepsList steps={steps} />
      </CardContent>
    </Card>
  );
}

/** Once results are the page's content, the progress and the steps fold into one closed section. */
function FoldedWorkflowSteps({
  snapshot,
  summary,
}: {
  snapshot: VaxpipeRunSnapshot;
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card size="sm">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-3 text-left">
          {open ? (
            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium">Workflow steps</span>
          <span className="text-xs text-muted-foreground">{summary}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-3 grid gap-4 px-3 pt-3">
            <RunProgress progress={snapshot.progress} />
            <RunStepsList steps={snapshot.steps} />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

/**
 * The Vaxpipe run page: polls the run until it is over, keeps the last good
 * state on screen through a failed poll, and shows results once delivered.
 */
export function RunPageClient({ id }: { id: string }) {
  const query = useVaxpipeRun(id);
  const { data, error, dataUpdatedAt, isFetching, refetch } = query;
  // TanStack drops a data-less query's error on every refetch; this keeps it on screen.
  const shownError = useKeptQueryError(
    { error, hasData: data !== undefined },
    id,
  );
  const now = useNow(awaitsDelivery(data?.run), 10_000);
  const refresh = () => {
    void refetch();
  };

  if (!data) {
    if (shownError === null) return <RunPageSkeleton />;
    const message = formatUserFacingErrorMessage(shownError, runErrorFallback);
    return isNotFound(shownError) ? (
      <ErrorPanel
        title="Run not found"
        message={message}
        retry={null}
        backHref={vaxpipeRunsPath}
        backLabel="Back to Vaxpipe runs"
      />
    ) : (
      <ErrorPanel
        title="Could not load this run"
        message={message}
        retry={<QueryRetryButton retrying={isFetching} onRetry={refresh} />}
        backHref={vaxpipeRunsPath}
        backLabel="Back to Vaxpipe runs"
      />
    );
  }

  const { run, progress, steps } = data;
  const stage = resultsStage(run, now);
  const terminal = isTerminalRunState(run.state);
  const stillPolling = !terminal || stage === "delivering";
  const showFailures = run.error !== null || failedLeafSteps(steps).length > 0;
  const lastUpdated = formatClockTime(dataUpdatedAt);
  const foldedSummary = `${String(progress.finished)} of ${String(progress.total)} steps · ${formatRunDuration(runElapsedSeconds(run, now))}`;

  return (
    <div className="flex flex-col gap-flow">
      <RunHeader run={run} stage={stage} onCancelled={refresh} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {terminal && stage === "delivering" && (
          // `null` is "unknown" (a GoWe without server-side staging never says), so it makes no claim about an upload.
          <span>
            {run.outputState === "uploading"
              ? "Finished — uploading results…"
              : "Finished — results may still be arriving…"}
          </span>
        )}
        {terminal && stage !== "delivering" && (
          <>
            <span>Finished — no longer updating</span>
            {/* A slow delivery's alert below carries the Refresh, so there is one. */}
            {stage !== "delivery-slow" && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isFetching}
                onClick={refresh}
              >
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                Refresh
              </Button>
            )}
          </>
        )}
        <span>Last updated {lastUpdated}</span>
      </div>

      {error && (
        <Alert size="sm" role="status">
          <CloudOff aria-hidden="true" />
          <AlertDescription>
            <p className="text-foreground">
              {`Could not reach GoWe on the last update — showing the last known state from ${lastUpdated}.${stillPolling ? " Retrying automatically." : ""}`}
            </p>
            <p>{formatUserFacingErrorMessage(error, runErrorFallback)}</p>
            <QueryRetryButton retrying={isFetching} onRetry={refresh} />
          </AlertDescription>
        </Alert>
      )}

      {stage !== "none" && (
        <ResultsSection run={run} onRefresh={refresh} refreshing={isFetching} />
      )}

      {stage === "ready" ? (
        <>
          {showFailures && <FailedStepsPanel error={run.error} steps={steps} />}
          <FoldedWorkflowSteps snapshot={data} summary={foldedSummary} />
        </>
      ) : (
        <>
          <RunProgressCard progress={progress} />
          {showFailures && <FailedStepsPanel error={run.error} steps={steps} />}
          <StepsCard steps={steps} />
        </>
      )}
    </div>
  );
}
