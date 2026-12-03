"use client";

import { useId, useRef, useState } from "react";
import { CircleAlert, TriangleAlert } from "lucide-react";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useKeptQueryError } from "@/hooks/services/jobs/use-kept-query-error";
import { useVaxpipeResults } from "@/hooks/services/vaxpipe/use-vaxpipe-results";
import { useVaxpipeResultsManifest } from "@/hooks/services/vaxpipe/use-vaxpipe-results-manifest";
import { useNow } from "@/hooks/use-now";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import { buildConsensus } from "@/lib/vaxpipe/results/consensus";
import {
  branchLabels,
  type ResultsManifest,
} from "@/lib/vaxpipe/results/types";
import { resultsStage } from "@/lib/vaxpipe/results-stage";

import { awaitsDelivery, deliveryDeadlineMs } from "../run-page-utils";
import { ResultsBranchCard } from "./results-branch-card";
import { ResultsConsensusTable } from "./results-consensus-table";
import {
  OutputFolderLink,
  RefreshButton,
  ResultsDeliveryState,
} from "./results-delivery-state";
import { ResultsDownloads } from "./results-downloads";
import { LazyStructurePanel } from "./lazy-structure-panel";
import {
  selectedMutationOf,
  type ResultsSelection,
} from "./results-selection";
import { RunFactsCard } from "./run-facts-card";

const manifestErrorFallback = "GoWe did not return the results.";

function ResultsSkeleton() {
  return (
    <div className="flex flex-col gap-flow" aria-busy="true">
      <span className="sr-only">Loading the results…</span>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/** What is wrong with each design branch that has no rows to show; a branch that is ready adds nothing. */
function BranchNotice({
  result,
  onRetry,
}: {
  result: BranchResult;
  onRetry: () => void;
}) {
  const label = branchLabels[result.branch];
  switch (result.status) {
    case "fetch-error":
      return (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {`Could not read the ${label} results`}
          </AlertTitle>
          <AlertDescription>
            <p className="wrap-break-word">{result.error}</p>
            {/* Never retrying here: while the reads run the branch is "loading", which this alert gives way to. */}
            <QueryRetryButton retrying={false} onRetry={onRetry} />
          </AlertDescription>
        </Alert>
      );
    case "invalid":
      return (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            <p className="wrap-break-word">
              {`${label} output is malformed: ${result.error ?? "its files could not be read."}`}
            </p>
          </AlertDescription>
        </Alert>
      );
    case "not-produced":
      return (
        <p className="text-sm text-muted-foreground">{result.error}</p>
      );
    case "loading":
      return (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Spinner aria-hidden="true" />
          {`Reading the ${label} results…`}
        </p>
      );
    case "ready":
      return null;
  }
}

function LoadedResults({
  run,
  manifest,
}: {
  run: VaxpipeRunSummary;
  manifest: ResultsManifest;
}) {
  const titleId = useId();
  const { branches, retry } = useVaxpipeResults(manifest);
  // The branch card picks it (from the table or the chart) and clears it when the shown branch changes.
  const [selected, setSelected] = useState<ResultsSelection | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // A branch's Retry button leaves with its alert as soon as the reads start
  // (the alert gives way to "Reading the … results"), and focus would go with
  // it. The section heading outlives the reads, the all-loading skeleton
  // included, so focus waits there until the viewer moves it.
  const retryReads = () => {
    headingRef.current?.focus();
    retry();
  };

  const allLoading =
    branches.length > 0 && branches.every((item) => item.status === "loading");
  const ready = branches.filter((item) => item.status === "ready");
  const consensus = buildConsensus(
    ready.map(({ branch, rows }) => ({ branch, rows })),
  );
  return (
    <section className="flex flex-col gap-flow" aria-labelledby={titleId}>
      <h2 id={titleId} ref={headingRef} tabIndex={-1} className="sr-only">
        Results
      </h2>
      {allLoading ? (
        <ResultsSkeleton />
      ) : (
        <>
          {branches.map((item) => (
            <BranchNotice key={item.branch} result={item} onRetry={retryReads} />
          ))}
          {ready.length > 0 && (
            <ResultsConsensusTable
              rows={consensus}
              branchCount={ready.length}
              sample={manifest.sample ?? run.sample}
            />
          )}
          <ResultsBranchCard
            branches={branches}
            selected={selected}
            onSelect={setSelected}
            renderActiveBranch={(active) => (
              <LazyStructurePanel
                structure={manifest.structure}
                chain={manifest.chain}
                branch={active.branch}
                rows={active.rows}
                selected={selected}
              />
            )}
          />
          <div className="grid gap-flow lg:grid-cols-2">
            <RunFactsCard
              run={run}
              manifest={manifest}
              selected={selectedMutationOf(branches, selected)}
            />
            <ResultsDownloads manifest={manifest} />
          </div>
        </>
      )}
    </section>
  );
}

/** A delivered run's results: the manifest first, then the files it lists. */
function ReadyResults({ run }: { run: VaxpipeRunSummary }) {
  const { data: manifest, error, isFetching, refetch } =
    useVaxpipeResultsManifest(run.id, true);
  // TanStack drops a data-less query's error on every refetch; this keeps it on screen.
  const shownError = useKeptQueryError(
    { error, hasData: manifest !== undefined },
    run.id,
  );
  const refresh = () => {
    void refetch();
  };

  if (manifest === undefined) {
    if (shownError === null) return <ResultsSkeleton />;
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>
          Could not load the results
        </AlertTitle>
        <AlertDescription>
          <p className="wrap-break-word">
            {formatUserFacingErrorMessage(shownError, manifestErrorFallback)}
          </p>
          <QueryRetryButton retrying={isFetching} onRetry={refresh} />
        </AlertDescription>
      </Alert>
    );
  }

  if (manifest.problems.length > 0) {
    return (
      <Alert variant="warning">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>Completed, but GoWe reported no usable result files</AlertTitle>
        <AlertDescription>
          <ul role="list" className="grid list-disc gap-0.5 pl-4">
            {manifest.problems.map((problem, index) => (
              <li key={`${String(index)}:${problem}`} className="wrap-break-word">
                {problem}
              </li>
            ))}
          </ul>
          {error && (
            <p className="text-destructive">
              {`Could not refresh: ${formatUserFacingErrorMessage(error, manifestErrorFallback)}`}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <RefreshButton onRefresh={refresh} refreshing={isFetching} />
            <OutputFolderLink
              href={
                manifest.folderPath === null
                  ? null
                  : buildFolderHref(manifest.folderPath)
              }
            />
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  return <LoadedResults run={run} manifest={manifest} />;
}

interface ResultsSectionProps {
  run: VaxpipeRunSummary;
  /** Re-reads the run: the Refresh of a delivery that is taking long. */
  onRefresh: () => void;
  /** The run is being read. */
  refreshing: boolean;
}

/**
 * A finished run's results, by where GoWe is in delivering them
 * (`resultsStage`): nothing yet, still uploading, too slow, failed, or ready,
 * which reads the manifest and then each design branch's files.
 */
export function ResultsSection({
  run,
  onRefresh,
  refreshing,
}: ResultsSectionProps) {
  // Stops at the end of the delivery window: after it the stage no longer changes with the clock.
  const now = useNow(awaitsDelivery(run), 10_000, deliveryDeadlineMs(run));
  const stage = resultsStage(run, now);
  if (stage === "none") return null;
  if (stage === "ready") return <ReadyResults run={run} />;
  return (
    <ResultsDeliveryState
      stage={stage}
      run={run}
      onRefresh={onRefresh}
      refreshing={refreshing}
    />
  );
}
