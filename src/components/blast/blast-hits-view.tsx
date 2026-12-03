"use client";

import type { ReactNode } from "react";
import { CircleAlert, Download, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button-variants";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { applyHitDetails } from "@/lib/blast/hit-details";
import type { BlastHit, BlastResultSet } from "@/lib/blast/types";
import { getOutputFile, getOutputPath } from "@/lib/jobs/formatting";
import {
  cn,
  formatPrefixedErrorMessage,
  formatUserFacingErrorMessage,
} from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";
import { BlastHitsWorkspace } from "./blast-hits-workspace";
import { BlastResultTooLargeError } from "./load-blast-result";
import { useBlastResult } from "./use-blast-result";
import { useBlastHitDetails } from "./use-blast-hit-details";

/** Queries without hits named in their alert; the rest are counted. */
const namedQueriesWithoutHits = 10;

/** `useBlastHitDetails` keys its queries on its hits, so an empty list must be the same list each render. */
const noHits: BlastHit[] = [];

function countOf(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

function queriesWithoutHitsText(queryIds: string[]): string {
  const named = queryIds.slice(0, namedQueriesWithoutHits).join(", ");
  const rest = queryIds.length - namedQueriesWithoutHits;
  return rest > 0
    ? `No hits for ${named} and ${String(rest)} more`
    : `No hits for ${named}`;
}

/**
 * Every state but the workspace keeps the page's right gutter (the shell's, which narrows below `lg`) and a
 * collection's top gap: the shell's fill region runs past the gutter to the page's right edge, so that the
 * workspace's rail and detail panel sit flush.
 */
function Gutter({ children }: { children: ReactNode }) {
  return <div className="pt-3 pr-2 sm:pr-3 lg:pr-4">{children}</div>;
}

function LoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading BLAST results"
      className="grid gap-3 pt-1 pr-2 sm:pr-3 lg:pr-4"
    >
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function LoadFailure({
  error,
  retrying,
  onRetry,
}: {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  if (error instanceof BlastResultTooLargeError) {
    return (
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>The BLAST results are too large to show here</AlertTitle>
        <AlertDescription>
          <p>{error.message}</p>
          <a
            href={error.rawUrl}
            download="blast_out.json"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <Download data-icon="inline-start" aria-hidden="true" />
            Download blast_out.json
          </a>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>Could not load the BLAST results</AlertTitle>
      <AlertDescription>
        <p>
          {formatUserFacingErrorMessage(
            error,
            "The workspace did not return the BLAST results.",
          )}
        </p>
        <QueryRetryButton retrying={retrying} onRetry={onRetry} />
      </AlertDescription>
    </Alert>
  );
}

function HitsLoaded({
  task,
  result,
  outputFile,
}: {
  task: JobListItem;
  result: BlastResultSet;
  outputFile: string;
}) {
  const identity = `${task.id}:${task.completed_time ?? ""}`;
  // Mounted once the result file is parsed, so the lookup starts only then: until then there are no hits to look up.
  const lookup = useBlastHitDetails(
    result.hits.length > 0 ? result.hits : noHits,
  );
  const detailsRetry = useRetryKeepingError(
    {
      error: lookup.error,
      isFetching: lookup.isFetching,
      refetch: lookup.refetch,
    },
    identity,
  );
  const hits = applyHitDetails(result.hits, lookup.details);

  if (hits.length === 0) {
    // No table, so no workspace: the note stays at the top, as the other states do.
    return (
      <Gutter>
        <Alert>
          <Info aria-hidden="true" />
          <AlertTitle>BLAST finished with no hits</AlertTitle>
          <AlertDescription>
            <p>
              BLAST searched {countOf(result.queryCount, "query", "queries")}{" "}
              and found no hits for any of them.
            </p>
          </AlertDescription>
        </Alert>
      </Gutter>
    );
  }

  // Shown under the toolbar, inside the workspace, so they never sit beside the rail.
  const alerts =
    detailsRetry.error || result.queriesWithoutHits.length > 0 ? (
      <>
        {detailsRetry.error ? (
          <Alert>
            <Info aria-hidden="true" />
            <AlertDescription>
              <p>
                {formatPrefixedErrorMessage(
                  "Genome, product, gene and locus tag details could not be loaded",
                  detailsRetry.error,
                )}
              </p>
              <QueryRetryButton
                retrying={detailsRetry.retrying}
                onRetry={detailsRetry.retry}
              />
            </AlertDescription>
          </Alert>
        ) : null}
        {result.queriesWithoutHits.length > 0 ? (
          <Alert>
            <Info aria-hidden="true" />
            <AlertDescription>
              <p>{queriesWithoutHitsText(result.queriesWithoutHits)}</p>
            </AlertDescription>
          </Alert>
        ) : null}
      </>
    ) : null;

  return (
    <BlastHitsWorkspace
      hits={hits}
      details={lookup.details}
      detailsLoading={lookup.isLoading}
      detailsError={detailsRetry.error}
      outputFile={outputFile}
      alerts={alerts}
    />
  );
}

/**
 * The job page's Hits view of a completed BLAST job: the hits workspace once `blast_out.json` is parsed, or the state
 * that stands in for it (a missing output location, the loading skeleton, a load failure with its Retry or the raw
 * file of a result too large to parse, "no hits"). Its parent gives it a definite height (a flex column with one),
 * which the workspace fills.
 */
export function BlastHitsView({ task }: { task: JobListItem }) {
  const outputPath = getOutputPath(task);
  const outputFile = getOutputFile(task);
  const resultQuery = useBlastResult(task);
  const resultRetry = useRetryKeepingError(
    resultQuery,
    `${task.id}:${task.completed_time ?? ""}`,
  );
  const missing = [
    outputPath ? null : "output_path",
    outputFile ? null : "output_file",
  ].filter((name) => name !== null);

  if (missing.length > 0) {
    return (
      <Gutter>
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>The BLAST results cannot be found</AlertTitle>
          <AlertDescription>
            <p>
              This job did not record its {missing.join(" or ")}, so there is no
              folder to read the results from.
            </p>
          </AlertDescription>
        </Alert>
      </Gutter>
    );
  }

  const result = resultQuery.data;
  if (!result) {
    if (resultRetry.error) {
      return (
        <Gutter>
          <LoadFailure
            error={resultRetry.error}
            retrying={resultRetry.retrying}
            onRetry={resultRetry.retry}
          />
        </Gutter>
      );
    }
    return <LoadingSkeleton />;
  }

  return <HitsLoaded task={task} result={result} outputFile={outputFile} />;
}
