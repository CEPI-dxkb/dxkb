"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { CodeMirrorText } from "@/components/workspace/file-viewer/viewers/codemirror-text";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useJobOutput } from "@/hooks/services/jobs/use-job-detail";
import { formatUserFacingErrorMessage } from "@/lib/utils";

export type OutputType = "stdout" | "stderr";

/** The backend serves a whole log per request (no Range), and the job script dumps its parameters first. */
const logTailBytes = 65_536;

/**
 * How long a section the reader just opened keeps being scrolled into view. Its panel grows over a 100 ms height
 * transition (and clips its content until it has grown), so one scroll at the moment of opening finds nothing to
 * scroll to; with `prefers-reduced-motion` there is no transition, but the panel still starts a frame at height 0.
 */
export const revealWindowMs = 250;

/**
 * How long after the click an output that has only now loaded still pulls the page to its section. A slow log must
 * not scroll the page back, seconds later, to a section the reader has since moved away from.
 */
export const revealLoadLimitMs = 1_500;

export const outputLabels: Record<OutputType, string> = {
  stdout: "Standard output",
  stderr: "Error output",
};

/**
 * The number of the line that holds `text[index]`, counting line breaks as CodeMirror does (`\n`, `\r\n` and a lone
 * `\r` each end a line). It is the number a cut that starts at `index` shows beside its first line.
 */
export function lineNumberAt(text: string, index: number): number {
  const prefix = text.slice(0, index);
  const lineBreak = /\r\n?|\n/g;
  let line = 1;
  while (lineBreak.test(prefix)) line += 1;
  return line;
}

/** Where a line starts at or after `index`, with the line breaks of `lineNumberAt`; `index` itself when none follows. */
function lineStartFrom(text: string, index: number): number {
  const before = text[index - 1];
  // A lone `\r` ends a line; a `\r` whose `\n` is at `index` does not end it until that `\n`.
  if (before === "\n" || (before === "\r" && text[index] !== "\n")) {
    return index;
  }
  const lineBreak = /\r\n?|\n/g;
  lineBreak.lastIndex = index;
  const match = lineBreak.exec(text);
  return match ? match.index + match[0].length : index;
}

/**
 * The last 64 KB of `text`, starting after the first line break inside the cut so no line shows half; a cut that
 * already starts a line (the character before it ends a line) is kept whole. Line breaks are those of
 * `lineNumberAt`. `firstLine` is the number of the first line shown in the whole text (1 when nothing is cut), so
 * the gutter numbers a tail truthfully. Shared with `JobLogsView`.
 */
export function tailLog(text: string): {
  shown: string;
  truncated: boolean;
  firstLine: number;
} {
  if (text.length <= logTailBytes) {
    return { shown: text, truncated: false, firstLine: 1 };
  }
  const start = lineStartFrom(text, text.length - logTailBytes);
  return {
    shown: text.slice(start),
    truncated: true,
    firstLine: lineNumberAt(text, start),
  };
}

/**
 * Scrolls `element` into view (the least scroll that shows it) now and on every frame for `windowMs`, so the scroll
 * follows a panel that is still growing; `onDone` runs when the window ends, not when it is cancelled. Returns the
 * cancel function.
 */
function keepInView(
  element: HTMLElement,
  windowMs: number,
  onDone: () => void,
): () => void {
  const end = performance.now() + windowMs;
  let frame = 0;
  const step = () => {
    element.scrollIntoView({ block: "nearest" });
    if (performance.now() < end) {
      frame = requestAnimationFrame(step);
    } else {
      onDone();
    }
  };
  step();
  return () => {
    cancelAnimationFrame(frame);
  };
}

function LogText({ label, text }: { label: string; text: string }) {
  const { shown, truncated, firstLine } = tailLog(text);

  return (
    <div className="grid gap-1">
      {truncated && (
        <p className="text-2xs text-muted-foreground">
          Showing the last 64 KB.
        </p>
      )}
      {/* The file viewer's CodeMirror text: it follows new lines while the reader is at the bottom, and grows with
          the log up to 32rem before it scrolls. Its line numbers start at the first line of the tail. */}
      <CodeMirrorText
        text={shown}
        label={label}
        wrap={false}
        firstLine={firstLine}
        size="fit"
      />
    </div>
  );
}

function LogSection({
  jobId,
  outputType,
  active,
  defaultOpen,
}: {
  jobId: string;
  outputType: OutputType;
  active: boolean;
  defaultOpen: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultOpen);
  const output = useJobOutput(jobId, outputType, expanded, active && expanded);
  const outputRetry = useRetryKeepingError(output, `${jobId}:${outputType}`);
  const label = outputLabels[outputType];
  const rootRef = useRef<HTMLDivElement>(null);
  // The `performance.now()` until which this section may still be scrolled to, or 0 for never. The reader opening
  // the section sets it (the default-open of an active job never does) and it stays until the output has loaded: the
  // skeleton that stands in for it is shorter than the log that replaces it. An output that lands after the limit
  // does not scroll the page (`revealLoadLimitMs`).
  const revealUntilRef = useRef(0);
  const settled = output.data !== undefined || Boolean(outputRetry.error);

  // The logs sit at the end of the page, so an opened output can land below the fold of a page that now scrolls:
  // bring the section (its toggle and its panel, so the toggle never scrolls out of sight above a long log)
  // into view, and again once the output has loaded.
  useEffect(() => {
    const root = rootRef.current;
    if (!expanded || revealUntilRef.current === 0 || !root) return;
    if (performance.now() > revealUntilRef.current) {
      revealUntilRef.current = 0;
      return;
    }
    return keepInView(root, revealWindowMs, () => {
      if (settled) revealUntilRef.current = 0;
    });
  }, [expanded, settled]);

  function handleOpenChange(open: boolean) {
    revealUntilRef.current = open ? performance.now() + revealLoadLimitMs : 0;
    setExpanded(open);
  }

  let body: ReactNode;
  if (outputRetry.error) {
    body = (
      <Alert variant="destructive">
        <AlertTitle>Could not load the {label.toLowerCase()}</AlertTitle>
        <AlertDescription>
          <p>
            {formatUserFacingErrorMessage(
              outputRetry.error,
              "The job service did not return this output.",
            )}
          </p>
          <QueryRetryButton
            retrying={outputRetry.retrying}
            onRetry={outputRetry.retry}
          />
        </AlertDescription>
      </Alert>
    );
  } else if (output.data === undefined) {
    body = (
      <div role="status" aria-label={`Loading the ${label.toLowerCase()}`}>
        <Skeleton className="h-16 w-full" />
      </div>
    );
  } else if (output.data === "") {
    body = (
      <p className="text-xs text-muted-foreground italic">
        {active ? "No output yet." : "No output."}
      </p>
    );
  } else {
    body = <LogText label={label} text={output.data} />;
  }

  return (
    <Collapsible
      ref={rootRef}
      open={expanded}
      onOpenChange={handleOpenChange}
      className="border-t first:border-t-0"
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 bg-muted/60 px-3 py-2 text-left text-xs font-semibold hover:bg-muted">
        {expanded ? (
          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="bg-muted/20 p-3">{body}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * Refetches every output of `jobId` from scratch: a read still in flight is cancelled first, because it may have been
 * answered before the job's last lines were written and an invalidation alone would reuse it (TanStack starts a new
 * request in its place only for a query that already has data). Shared with `JobLogsView`.
 */
export async function refetchFinalOutput(
  queryClient: QueryClient,
  jobId: string,
) {
  const queryKey = ["job-output", jobId];
  await queryClient.cancelQueries({ queryKey });
  await queryClient.invalidateQueries({ queryKey });
}

/**
 * The job's standard and error output, refetched every 5 s while the job is `active` and the section is open.
 * Standard output opens by default when the page first shows an active job.
 */
export function JobLogTail({
  jobId,
  active,
}: {
  jobId: string;
  active: boolean;
}) {
  const queryClient = useQueryClient();
  // Starts as "was active" so a page that opens on a finished job also refreshes once: an output viewed earlier
  // (in the Jobs panel, or here while the job ran) is cached for 60 s and would otherwise show without its last lines.
  const wasActiveRef = useRef(true);
  const [openAtStart] = useState(active);

  // Live polling stops at a terminal status and the output keeps a 60 s stale time, so the lines written last
  // would be missed: refetch every output of this job once as it leaves the active statuses (or is first seen
  // finished). This also refreshes the failure alert's stderr in `JobLiveView`, which shares the query key.
  useEffect(() => {
    if (wasActiveRef.current && !active) {
      void refetchFinalOutput(queryClient, jobId);
    }
    wasActiveRef.current = active;
  }, [active, jobId, queryClient]);

  return (
    <section
      aria-label="Job logs"
      className="overflow-hidden rounded-md border"
    >
      <LogSection
        jobId={jobId}
        outputType="stdout"
        active={active}
        defaultOpen={openAtStart}
      />
      <LogSection
        jobId={jobId}
        outputType="stderr"
        active={active}
        defaultOpen={false}
      />
    </section>
  );
}
