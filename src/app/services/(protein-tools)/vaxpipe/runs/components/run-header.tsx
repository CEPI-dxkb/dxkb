"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, FolderOpen } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Card, CardContent } from "@/components/ui/card";
import { useNow } from "@/hooks/use-now";
import { formatDate } from "@/lib/services/workspace/helpers";
import { formatRunDuration, runElapsedSeconds } from "@/lib/vaxpipe/format";
import {
  isTerminalRunState,
  type VaxpipeRunSummary,
} from "@/lib/vaxpipe/gowe-types";
import type { ResultsStage } from "@/lib/vaxpipe/results-stage";

import { CancelRunDialog } from "./cancel-run-dialog";
import { CopyTextButton } from "./copy-text-button";
import { outputFolderHref, vaxpipeRunsPath } from "./run-page-utils";
import { RunStateBadge } from "./run-state-badge";

/** Nothing has focus: it went with an element that unmounted. */
function focusWasLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

function isCancellable(run: VaxpipeRunSummary): boolean {
  return run.normalizedState === "PENDING" || run.normalizedState === "RUNNING";
}

/**
 * Where a COMPLETED run's files are: a link once delivered, a warning when the
 * upload failed. Nothing while GoWe is still uploading (the results section's
 * alert says so, once) or when the upload is overdue (the same section says
 * that and carries the folder link).
 */
function OutputLocation({
  run,
  stage,
}: {
  run: VaxpipeRunSummary;
  stage: ResultsStage | undefined;
}) {
  if (run.normalizedState !== "COMPLETED") return null;
  if (stage === "delivery-slow") return null;
  if (run.outputState === "uploading") return null;
  if (run.outputState === "upload_failed") {
    return (
      <p className="text-sm text-warning">
        The results could not be copied to the workspace.
      </p>
    );
  }
  // Delivered, or a GoWe without server-side staging (no delivery state): the destination is known either way.
  const href = outputFolderHref(run.outputDestination);
  if (href === null) return null;
  return (
    <Link
      href={href}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <FolderOpen data-icon="inline-start" aria-hidden="true" />
      Open output folder
    </Link>
  );
}

/** One labelled fact of a `<dl>`; the label is the term and the value the definition. */
export function RunFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-sm">{children}</dd>
    </div>
  );
}

interface RunHeaderProps {
  run: VaxpipeRunSummary;
  /** Where the run is on its way to showing results (`resultsStage`). */
  stage?: ResultsStage;
}

/** The run's title, state, facts, live elapsed time and actions. */
export function RunHeader({ run, stage }: RunHeaderProps) {
  const now = useNow(!isTerminalRunState(run.state));
  const elapsed = formatRunDuration(runElapsedSeconds(run, now));
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Set when the viewer opens the cancel confirmation, not when the cancel
  // succeeds: a read can show the run stopped while the dialog is still open
  // or its request is in flight, and that unmounts the dialog before any
  // success callback runs. Cleared when the dialog is closed without a cancel
  // (Keep running), so a run that ends later moves nothing.
  const [cancelEngaged, setCancelEngaged] = useState(false);
  const cancellable = isCancellable(run);

  // The Cancel button (or the open dialog) unmounts once a read shows the run
  // stopped, taking focus with it; the page title is the nearest stable place
  // to put it, without scrolling the page back up to it. Only focus that was
  // lost moves.
  useEffect(() => {
    if (cancelEngaged && !cancellable && focusWasLost()) {
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [cancelEngaged, cancellable]);

  return (
    <Card size="sm">
      <CardContent className="grid gap-3">
        <div>
          <Link
            href={vaxpipeRunsPath}
            className={buttonVariants({ variant: "link", size: "xs" })}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Vaxpipe runs
          </Link>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="min-w-0 truncate text-xl font-semibold"
              title={run.sample ?? undefined}
            >
              {run.sample ?? "Vaxpipe run"}
            </h1>
            <RunStateBadge state={run.state} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {cancellable && (
              <CancelRunDialog
                runId={run.id}
                onOpen={() => {
                  setCancelEngaged(true);
                }}
                onDismiss={() => {
                  setCancelEngaged(false);
                }}
              />
            )}
            <OutputLocation run={run} stage={stage} />
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <RunFact label="Submission">
            <span className="min-w-0 truncate font-mono text-xs" title={run.id}>
              {run.id}
            </span>
            <CopyTextButton text={run.id} label="Copy submission id" />
          </RunFact>
          <RunFact label="Created">
            {run.createdAt ? formatDate(run.createdAt) : "—"}
          </RunFact>
          <RunFact label="Elapsed">
            <span className="tabular-nums">{elapsed}</span>
          </RunFact>
        </dl>
      </CardContent>
    </Card>
  );
}
