"use client";

import Link from "next/link";
import { Plus, RotateCw } from "lucide-react";

import { ErrorPanel } from "@/components/errors/error-panel";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card, CardContent } from "@/components/ui/card";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useKeptQueryError } from "@/hooks/services/jobs/use-kept-query-error";
import { useVaxpipeRuns } from "@/hooks/services/vaxpipe/use-vaxpipe-runs";
import { useNow } from "@/hooks/use-now";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import { isActiveRunState } from "@/lib/vaxpipe/gowe-types";

import { KeptDataAlert } from "./kept-data-alert";
import { formatClockTime } from "./run-page-utils";
import { RunsTable, RunsTableSkeleton } from "./runs-table";

const runsErrorFallback = "GoWe did not return your runs.";

/**
 * The signed-in user's Vaxpipe runs, newest first. Polls while any run is
 * going, and keeps the last good list on screen through a failed poll.
 */
export function RunsPageClient() {
  const { data, error, dataUpdatedAt, isFetching, refetch } = useVaxpipeRuns();
  // TanStack drops a data-less query's error on every refetch; this keeps it on screen.
  const shownError = useKeptQueryError({ error, hasData: data !== undefined });
  const hasActiveRun = data?.runs.some((run) => isActiveRunState(run.state)) ?? false;
  const now = useNow(hasActiveRun);
  const refresh = () => {
    void refetch();
  };
  const lastUpdated = formatClockTime(dataUpdatedAt);

  return (
    <div className="flex flex-col gap-flow">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-xl font-semibold">Vaxpipe runs</h1>
        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <span className="text-xs text-muted-foreground">
              Last updated {lastUpdated}
            </span>
          )}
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
          <Link
            href="/services/vaxpipe"
            className={buttonVariants({ size: "xs" })}
          >
            <Plus data-icon="inline-start" aria-hidden="true" />
            New run
          </Link>
        </div>
      </div>

      {data && error && (
        <KeptDataAlert
          error={error}
          fallbackMessage={runsErrorFallback}
          kept="list"
          lastUpdated={lastUpdated}
          retryingAutomatically={hasActiveRun}
          retrying={isFetching}
          onRetry={refresh}
        />
      )}

      {data ? (
        <Card size="sm">
          <CardContent>
            {data.runs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {data.hasMore
                  ? "None of the newest runs GoWe returned are yours, but older runs may exist"
                  : "No Vaxpipe runs yet — start one on the Vaxpipe page"}
              </p>
            ) : (
              <RunsTable
                runs={data.runs}
                now={now}
                caption={
                  data.hasMore
                    ? `Showing the newest ${String(data.runs.length)} runs`
                    : undefined
                }
              />
            )}
          </CardContent>
        </Card>
      ) : shownError === null ? (
        <Card size="sm">
          <CardContent>
            <RunsTableSkeleton />
          </CardContent>
        </Card>
      ) : (
        <ErrorPanel
          title="Could not load your Vaxpipe runs"
          headingLevel="h2"
          message={formatUserFacingErrorMessage(shownError, runsErrorFallback)}
          retry={<QueryRetryButton retrying={isFetching} onRetry={refresh} />}
        />
      )}
    </div>
  );
}
