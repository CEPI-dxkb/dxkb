"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, RotateCw } from "lucide-react";

import { ErrorPanel } from "@/components/errors/error-panel";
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
import {
  isRunForbiddenError,
  isRunNotFoundError,
  useVaxpipeRun,
} from "@/hooks/services/vaxpipe/use-vaxpipe-run";
import { useNow } from "@/hooks/use-now";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { formatRunDuration, runElapsedSeconds } from "@/lib/vaxpipe/format";
import {
  isTerminalRunState,
  type VaxpipeRunSnapshot,
} from "@/lib/vaxpipe/gowe-types";
import { resultsStage } from "@/lib/vaxpipe/results-stage";

import { FailedStepsPanel, failedLeafSteps } from "./failed-steps-panel";
import { KeptDataAlert } from "./kept-data-alert";
import { ResultsSection } from "./results/results-section";
import { RunHeader } from "./run-header";
import {
  awaitsDelivery,
  deliveryDeadlineMs,
  formatClockTime,
  vaxpipeRunsPath,
} from "./run-page-utils";
import { RunProgress, RunProgressCard } from "./run-progress-card";
import { runStateLabel } from "./run-state-badge";
import { RunStepsList } from "./run-steps-list";

const runErrorFallback = "GoWe did not return this run.";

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
        {/* An h2 like the unfolded card's title, so the section stays in the page's outline. */}
        <h2>
          <CollapsibleTrigger className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-3 text-left">
            {open ? (
              <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium">Workflow steps</span>
            <span className="text-xs text-muted-foreground">{summary}</span>
          </CollapsibleTrigger>
        </h2>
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
  // The page's one clock for the results stage: the header, the status line
  // and the results section all get the stage computed from it below. It
  // stops at the end of the delivery window, after which nothing on the page
  // depends on the clock, and catches up at once when a read first shows a
  // window that is already over (useNow's `stopAt`).
  const now = useNow(
    awaitsDelivery(data?.run),
    10_000,
    deliveryDeadlineMs(data?.run),
  );
  const refresh = () => {
    void refetch();
  };

  if (!data) {
    if (shownError === null) return <RunPageSkeleton />;
    const message = formatUserFacingErrorMessage(shownError, runErrorFallback);
    if (isRunNotFoundError(shownError)) {
      return (
        <ErrorPanel
          title="Run not found"
          message={message}
          retry={null}
          backHref={vaxpipeRunsPath}
          backLabel="Back to Vaxpipe runs"
        />
      );
    }
    // Polling stops on a 403 too, but a gateway's 403 can be passing, so the
    // viewer can ask again without reloading the page.
    return (
      <ErrorPanel
        title={
          isRunForbiddenError(shownError)
            ? "You can't open this run"
            : "Could not load this run"
        }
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
      {/* Always mounted, and its text changes only when the run's state does, so a screen reader hears a transition (Running, then Completed) and not every poll. */}
      <span role="status" className="sr-only">
        {runStateLabel(run.state)}
      </span>
      <RunHeader run={run} stage={stage} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {/* While the results are being delivered the results section's alert is the one message about it. */}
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
        <KeptDataAlert
          error={error}
          fallbackMessage={runErrorFallback}
          kept="state"
          lastUpdated={lastUpdated}
          retryingAutomatically={stillPolling}
          retrying={isFetching}
          onRetry={refresh}
        />
      )}

      {stage !== "none" && (
        <ResultsSection
          run={run}
          stage={stage}
          onRefresh={refresh}
          refreshing={isFetching}
        />
      )}

      {stage === "ready" ? (
        <>
          {showFailures && <FailedStepsPanel error={run.error} steps={steps} />}
          <FoldedWorkflowSteps snapshot={data} summary={foldedSummary} />
        </>
      ) : (
        <>
          <RunProgressCard progress={progress} stopped={run.normalizedState === "CANCELLED"} />
          {showFailures && <FailedStepsPanel error={run.error} steps={steps} />}
          <StepsCard steps={steps} />
        </>
      )}
    </div>
  );
}
