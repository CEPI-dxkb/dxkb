"use client";

import { createElement, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button-variants";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { CodeMirrorText } from "@/components/workspace/file-viewer/viewers/codemirror-text";
import {
  useJobDetail,
  useJobOutput,
} from "@/hooks/services/jobs/use-job-detail";
import { ApiCallError } from "@/lib/api/types";
import { activeJobStatuses, failedJobStatuses } from "@/lib/jobs/constants";
import {
  formatElapsedSeconds,
  formatTime,
  getJobResultHref,
  getOutputName,
  runTimeText,
  toEpochSeconds,
} from "@/lib/jobs/formatting";
import { getJobResultView, type JobResultLayout } from "@/lib/jobs/result-views";
import { serviceDisplayName } from "@/lib/services/service-names";
import { cn, formatUserFacingErrorMessage, noop } from "@/lib/utils";
import type { JobListItem } from "@/types/workspace";
import { JobLogTail, lineNumberAt } from "./job-log-tail";
import { JobStatusAnnouncement, JobStatusBadge } from "./job-status-badge";

/** How many of the last lines of error output a failed job's excerpt shows; the full log stays in the logs below. */
const failureTailLines = 20;
/** A cap on the excerpt for logs with very long lines. */
const failureTailChars = 4_000;

const taskErrorFallback = "The job service did not return this job.";

// The elapsed-time clock: a store that ticks once a second only while subscribed, so a finished job stops it.
function subscribeToSecondTicks(onTick: () => void) {
  const timer = setInterval(onTick, 1_000);
  return () => {
    clearInterval(timer);
  };
}

function subscribeToNothing() {
  return noop;
}

function readNowSeconds() {
  return Math.floor(Date.now() / 1_000);
}

/** No clock on the server, so the first client render matches the server HTML. */
function readServerNowSeconds() {
  return null;
}

/**
 * An active job counts from its start (a running Slurm job can stay `pending` with `start_time` set), or from its
 * submission while it waits; a finished one shows its run time.
 */
function elapsedText(
  task: JobListItem,
  active: boolean,
  nowSeconds: number | null,
): string {
  const submitted = toEpochSeconds(task.submit_time);
  const started = toEpochSeconds(task.start_time);
  if (active) {
    if (nowSeconds === null) return "—";
    if (started !== undefined) {
      return `${formatElapsedSeconds(Math.max(0, nowSeconds - started))} since start`;
    }
    if (submitted !== undefined) {
      return `${formatElapsedSeconds(Math.max(0, nowSeconds - submitted))} since submission`;
    }
    return "—";
  }
  return runTimeText(task);
}

function activeNote(appId: string): string {
  return appId === "Homology"
    ? "BLAST writes its results when the search finishes. This page updates automatically."
    : "Results are written when the job finishes. This page updates automatically.";
}

/**
 * The last lines of a log, so the failure section does not hold the whole of it; the char cap starts at a line (a cut
 * that already starts one is kept whole). `firstLine` is the number of the first line shown in the whole log, so the
 * excerpt's gutter is true.
 */
export function condenseLog(text: string): { shown: string; firstLine: number } {
  const trimmed = text.trimEnd();
  const lines = trimmed.split("\n").slice(-failureTailLines).join("\n");
  let shown = lines;
  if (lines.length > failureTailChars) {
    const cut = lines.slice(-failureTailChars);
    if (lines[lines.length - failureTailChars - 1] === "\n") {
      shown = cut;
    } else {
      const lineStart = cut.indexOf("\n");
      shown = lineStart === -1 ? cut : cut.slice(lineStart + 1);
    }
  }
  // `shown` is the end of `trimmed`, so it starts where the characters before it end.
  return {
    shown,
    firstLine: lineNumberAt(trimmed, trimmed.length - shown.length),
  };
}

function ResultsFolderLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      <FolderOpen data-icon="inline-start" aria-hidden="true" />
      Open results folder
    </Link>
  );
}

/**
 * `workspace` only for a completed job whose registered view asks for it; every other state (loading, failed to
 * load, waiting, running, failed, cancelled, a view that stays in the flow) is `flow`.
 */
function layoutOf(task: JobListItem): JobResultLayout {
  if (task.status !== "completed") return "flow";
  return getJobResultView(task.app)?.layout ?? "flow";
}

/**
 * The page's box, full width in both layouts. `flow` grows with its content and `main` scrolls; it holds the job's
 * header, the outcome (the active note, a failure, a result view that stays in the flow) and the logs, padded `p-4`.
 * `workspace` is the whole page body of a completed job whose registered view asks for it: a plain flex column with
 * no padding of its own, `flex-1` inside `main` (a flex column with a definite height), so it is exactly `main`'s
 * height, which the view's own flexed height and `size-full` panels resolve against. The view (built from
 * `JobWorkspaceShell`) brings its own header, gutters and Logs, so the Frame adds none.
 */
function Frame({
  layout,
  children,
}: {
  layout: JobResultLayout;
  children: ReactNode;
}) {
  return (
    <div
      data-layout={layout}
      className={
        layout === "workspace"
          ? "flex min-h-0 w-full flex-1 flex-col"
          : "flex w-full flex-col gap-4 p-4"
      }
    >
      {children}
    </div>
  );
}

function BackToJobsLink() {
  return (
    <Link
      href="/jobs"
      className="inline-flex w-fit items-center gap-1 text-sm text-link hover:underline dark:hover:text-foreground"
    >
      <ArrowLeft className="size-3.5" aria-hidden="true" />
      Back to jobs
    </Link>
  );
}

function JobHeader({ task, active }: { task: JobListItem; active: boolean }) {
  const nowSeconds = useSyncExternalStore(
    active ? subscribeToSecondTicks : subscribeToNothing,
    readNowSeconds,
    readServerNowSeconds,
  );
  const outputName = getOutputName(task);

  return (
    <header className="grid gap-3">
      <BackToJobsLink />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">
          {serviceDisplayName(task.app, task.parameters)} job{" "}
          <span className="font-mono">{task.id}</span>
        </h1>
        <JobStatusBadge status={task.status} />
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="font-medium">Output name</dt>
          <dd className="break-all text-muted-foreground">{outputName}</dd>
        </div>
        <div>
          <dt className="font-medium">Submitted</dt>
          <dd className="text-muted-foreground">{formatTime(task.submit_time)}</dd>
        </div>
        <div>
          <dt className="font-medium">Started</dt>
          <dd className="text-muted-foreground">{formatTime(task.start_time)}</dd>
        </div>
        <div>
          <dt className="font-medium">Finished</dt>
          <dd className="text-muted-foreground">
            {formatTime(task.completed_time)}
          </dd>
        </div>
        <div>
          <dt className="font-medium">{active ? "Elapsed" : "Run time"}</dt>
          <dd className="text-muted-foreground tabular-nums">
            {elapsedText(task, active, nowSeconds)}
          </dd>
        </div>
      </dl>
    </header>
  );
}

/**
 * A failed job's error output, rendered below the failure alert rather than inside it: an alert's content is read
 * aloud when it mounts, and a traceback of up to 4,000 characters must not be.
 */
function FailureStderr({ jobId }: { jobId: string }) {
  const stderr = useJobOutput(jobId, "stderr", true);
  const stderrRetry = useRetryKeepingError(stderr, `${jobId}:stderr`);

  let body: ReactNode;
  if (stderrRetry.error) {
    body = (
      <Alert variant="destructive">
        <AlertTitle>Could not load the error output</AlertTitle>
        <AlertDescription>
          <p>
            {formatUserFacingErrorMessage(
              stderrRetry.error,
              "The job service did not return this output.",
            )}
          </p>
          <QueryRetryButton
            retrying={stderrRetry.retrying}
            onRetry={stderrRetry.retry}
          />
        </AlertDescription>
      </Alert>
    );
  } else if (stderr.data === undefined) {
    body = <p className="text-muted-foreground">Loading the error output…</p>;
  } else if (!stderr.data.trim()) {
    body = <p className="text-muted-foreground">The job wrote no error output.</p>;
  } else {
    const excerpt = condenseLog(stderr.data);
    body = (
      <>
        <p>The last lines of its error output:</p>
        {/* The file viewer's CodeMirror text (a named, `aria-live="off"` region whose text box Tab reaches), wrapped, in
            the excerpt's box: it grows with the lines up to 16rem and then scrolls. Named for the excerpt, not
            "Error output": the logs below name their error output region that, and two landmarks must not share a name. */}
        <CodeMirrorText
          text={excerpt.shown}
          label="Last lines of the error output"
          wrap
          firstLine={excerpt.firstLine}
          size="compact"
          className="w-full overflow-hidden rounded-md border"
        />
      </>
    );
  }
  return <div className="grid gap-2 text-sm">{body}</div>;
}

function JobOutcome({ task, active }: { task: JobListItem; active: boolean }) {
  const resultsHref = getJobResultHref(task);

  if (active) {
    return <p className="text-sm text-muted-foreground">{activeNote(task.app)}</p>;
  }

  if (task.status === "completed") {
    const resultView = getJobResultView(task.app);
    // Registry components are created once at module scope, so the element type is the same on every render and the
    // view keeps its state; `createElement` says so where JSX on a looked-up component reads as one made in render.
    if (resultView) return createElement(resultView.component, { task });
    return (
      <div className="grid justify-items-start gap-2 text-sm">
        <p>The job finished.</p>
        {resultsHref ? (
          <ResultsFolderLink href={resultsHref} />
        ) : (
          <p className="text-muted-foreground">This job recorded no output folder.</p>
        )}
      </div>
    );
  }

  if ((failedJobStatuses as readonly string[]).includes(task.status)) {
    return (
      <>
        <Alert variant="destructive">
          <AlertTitle>Job failed</AlertTitle>
          <AlertDescription>
            <p>The job ended with status “{task.status}”.</p>
            {resultsHref && <ResultsFolderLink href={resultsHref} />}
          </AlertDescription>
        </Alert>
        <FailureStderr jobId={task.id} />
      </>
    );
  }

  // Cancelled, deleted, or a status this app does not know: a fact, not an error.
  return (
    <div className="grid justify-items-start gap-2 text-sm">
      <p className="text-muted-foreground">
        This job ended with status “{task.status}”.
      </p>
      {resultsHref && <ResultsFolderLink href={resultsHref} />}
    </div>
  );
}

function JobLoadFailure({
  jobId,
  error,
  retrying,
  onRetry,
}: {
  jobId: string;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  const notFound = error instanceof ApiCallError && error.status === 404;
  return (
    <Alert variant="destructive">
      <AlertTitle>{notFound ? "Job not found" : `Could not load job ${jobId}`}</AlertTitle>
      <AlertDescription>
        <p>{formatUserFacingErrorMessage(error, taskErrorFallback)}</p>
        {notFound ? (
          <BackToJobsLink />
        ) : (
          <QueryRetryButton retrying={retrying} onRetry={onRetry} />
        )}
      </AlertDescription>
    </Alert>
  );
}

function StatusRefreshFailure({
  error,
  retrying,
  onRetry,
}: {
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>Could not refresh the job status</AlertTitle>
      <AlertDescription>
        <p>{formatUserFacingErrorMessage(error, taskErrorFallback)}</p>
        <p>The page shows the last status it received.</p>
        <QueryRetryButton retrying={retrying} onRetry={onRetry} />
      </AlertDescription>
    </Alert>
  );
}

/**
 * The job page: status, times and live logs while the task runs (polled by `useJobDetail` every 5 s while its
 * status is active), then the app's registered result view (`getJobResultView`) or its results folder once it
 * completes, or the error output when it fails. A completed job whose view registers `layout: "workspace"` gets the
 * view as the whole page body (it has its own header and Logs); every other state flows.
 *
 * The job's status is announced through one live region, `JobStatusAnnouncement`, rendered here first in every
 * state, so it is never remounted: a running job that completes swaps the flow page (with its header) for the
 * workspace view (with its own), which would replace any live region inside either header and drop the
 * announcement. The headers' status badges are therefore plain text, and the region says only a change of status
 * (never the status the page opened on).
 */
export function JobLiveView({ jobId }: { jobId: string }) {
  const detail = useJobDetail(jobId);
  const detailRetry = useRetryKeepingError(detail, jobId);
  const task = detail.data;

  let body: ReactNode;
  if (!task) {
    body = (
      <Frame layout="flow">
        <h1 className="text-xl font-semibold">
          Job <span className="font-mono">{jobId}</span>
        </h1>
        {detailRetry.error ? (
          <JobLoadFailure
            jobId={jobId}
            error={detailRetry.error}
            retrying={detailRetry.retrying}
            onRetry={detailRetry.retry}
          />
        ) : (
          <div role="status" aria-label="Loading job" className="grid gap-3">
            <Skeleton className="h-5 w-64" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}
      </Frame>
    );
  } else {
    const active = activeJobStatuses.includes(task.status);
    const refreshFailure = detailRetry.error ? (
      <StatusRefreshFailure
        error={detailRetry.error}
        retrying={detailRetry.retrying}
        onRetry={detailRetry.retry}
      />
    ) : null;
    const workspaceView =
      layoutOf(task) === "workspace" ? getJobResultView(task.app) : null;

    body = workspaceView ? (
      <Frame layout="workspace">
        {/* Above the view, with the shell's gutters; the view keeps its place (and its state) when this comes and goes. */}
        {refreshFailure ? (
          <div className="shrink-0 px-2 pt-4 sm:px-3 lg:px-4">
            {refreshFailure}
          </div>
        ) : null}
        {/* Registry components are created once at module scope, so the element type is the same on every render. */}
        {createElement(workspaceView.component, { task })}
      </Frame>
    ) : (
      <Frame layout="flow">
        <JobHeader task={task} active={active} />
        {refreshFailure}
        <JobOutcome task={task} active={active} />
        <JobLogTail jobId={task.id} active={active} />
      </Frame>
    );
  }

  return (
    <>
      <JobStatusAnnouncement status={task?.status} />
      {body}
    </>
  );
}
