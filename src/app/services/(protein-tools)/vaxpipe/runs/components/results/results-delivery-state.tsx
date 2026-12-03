"use client";

import Link from "next/link";
import { CircleAlert, FolderOpen, RotateCw, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Spinner } from "@/components/ui/spinner";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import type { ResultsStage } from "@/lib/vaxpipe/results-stage";

import { outputFolderHref } from "../run-page-utils";

/** The workspace folder the run writes to, as a link; nothing when GoWe named none. */
export function OutputFolderLink({ href }: { href: string | null }) {
  if (href === null) return null;
  return (
    <Link
      href={href}
      className={buttonVariants({ variant: "outline", size: "xs" })}
    >
      <FolderOpen data-icon="inline-start" aria-hidden="true" />
      Open output folder
    </Link>
  );
}

/** A manual re-read, for a state the page no longer polls. */
export function RefreshButton({
  onRefresh,
  refreshing,
}: {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={refreshing}
      onClick={onRefresh}
    >
      <RotateCw data-icon="inline-start" aria-hidden="true" />
      Refresh
    </Button>
  );
}

type DeliveryStage = Exclude<ResultsStage, "none" | "ready">;

interface ResultsDeliveryStateProps {
  stage: DeliveryStage;
  run: VaxpipeRunSummary;
  /** Re-reads the run (the page's own Refresh). */
  onRefresh: () => void;
  refreshing: boolean;
}

const noReasonText = "GoWe did not report a reason for the failure.";

/**
 * What stands in for the results while GoWe has not delivered them: still
 * copying (the page keeps polling), too slow (polling stopped, Refresh), or
 * failed (GoWe's own words; the workflow itself may have succeeded). Only an
 * `output_state` of `uploading` claims an upload: a missing one means "unknown"
 * (a GoWe without server-side staging never reports it).
 */
export function ResultsDeliveryState({
  stage,
  run,
  onRefresh,
  refreshing,
}: ResultsDeliveryStateProps) {
  const folderHref =
    run.outputDestination === null
      ? null
      : outputFolderHref(run.outputDestination);

  if (stage === "delivering") {
    return (
      <Alert role="status">
        <Spinner aria-hidden="true" />
        <AlertDescription>
          <p className="text-foreground">
            {run.outputState === "uploading"
              ? "Run finished — uploading results to your workspace…"
              : "Run finished — results may still be arriving in your workspace…"}
          </p>
        </AlertDescription>
      </Alert>
    );
  }

  if (stage === "delivery-slow") {
    return (
      <Alert variant="warning">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>Results are taking longer than expected to upload</AlertTitle>
        <AlertDescription>
          <p>
            The workflow finished, but GoWe has not reported the results as
            delivered. This page is no longer checking on its own.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
            <OutputFolderLink href={folderHref} />
          </div>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>Results could not be delivered</AlertTitle>
      <AlertDescription>
        <p className="font-medium wrap-break-word">
          {run.error?.message ?? noReasonText}
        </p>
        <p>
          The workflow itself may have finished; some files may be in the
          output folder.
        </p>
        <OutputFolderLink href={folderHref} />
      </AlertDescription>
    </Alert>
  );
}
