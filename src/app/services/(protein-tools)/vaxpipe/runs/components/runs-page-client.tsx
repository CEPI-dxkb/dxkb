"use client";

import Link from "next/link";
import { CloudOff, Plus, RotateCw } from "lucide-react";

import { ErrorPanel } from "@/components/errors/error-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card, CardContent } from "@/components/ui/card";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useKeptQueryError } from "@/hooks/services/jobs/use-kept-query-error";
import { useVaxpipeRuns } from "@/hooks/services/vaxpipe/use-vaxpipe-runs";
import { useNow } from "@/hooks/use-now";
import { formatUserFacingErrorMessage } from "@/lib/utils";

import { formatClockTime } from "./run-page-utils";
import { isActiveRun, RunsTable, RunsTableSkeleton } from "./runs-table";

const runsErrorFallback = "GoWe did not return your runs.";

/**
 * The signed-in user's Vaxpipe runs, newest first. Polls while any run is
 * going, and keeps the last good list on screen through a failed poll.
 */
export function RunsPageClient() {
  const { data, error, dataUpdatedAt, isFetching, refetch } = useVaxpipeRuns();
  // TanStack drops a data-less query's error on every refetch; this keeps it on screen.
  const shownError = useKeptQueryError({ error, hasData: data !== undefined });
  const hasActiveRun = data?.runs.some(isActiveRun) ?? false;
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
        <Alert size="sm" role="status">
          <CloudOff aria-hidden="true" />
          <AlertDescription>
            <p className="text-foreground">
              {`Could not reach GoWe on the last update — showing the last known list from ${lastUpdated}.${hasActiveRun ? " Retrying automatically." : ""}`}
            </p>
            <p>{formatUserFacingErrorMessage(error, runsErrorFallback)}</p>
            <QueryRetryButton retrying={isFetching} onRetry={refresh} />
          </AlertDescription>
        </Alert>
      )}

      {data ? (
        <Card size="sm">
          <CardContent>
            {data.runs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No Vaxpipe runs yet — start one on the Vaxpipe page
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
