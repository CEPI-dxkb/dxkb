"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ChevronsUpDown,
  Copy,
  Maximize2,
  Minimize2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { copyText } from "@/lib/clipboard";
import { formatInteger } from "@/lib/number-format";
import { cn, downloadBlob } from "@/lib/utils";
import { PanelSection } from "./panel-section";

/** The lines a compacted log keeps, at its end. */
const tailLines = 4;
/** A log taller than this (px, the list's `max-h-80`) is compacted; a shorter one is shown whole. */
const maxLogHeight = 320;
/**
 * Past this many lines a log is taller than `maxLogHeight` whatever wraps, since every row is at
 * least one 20 px line (`leading-5`): it is compacted from its first draw, before the section's
 * panel measures its opening height. Only a shorter log that wraps past 320 px is measured.
 */
const surelyTallLines = maxLogHeight / 20;
/** Past this many lines only the last ones are drawn, so a multi-MB log never becomes 100k DOM nodes. */
const maxDrawnLines = 2000;
const stamp = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\]\s?(.*)$/;
const exceptionLine = /^\w*(Error|Exception)\b.*:/;

/**
 * The text's lines, ended by `\n`, `\r\n` or a lone `\r` (as the job page's CodeMirror counts them), so a CRLF
 * line's stamp still matches; a final line break leaves an empty last element that is not a line.
 */
function splitLines(text: string): string[] {
  const all = text.split(/\r\n?|\n/);
  if (all.length > 1 && all[all.length - 1] === "") all.pop();
  return all;
}

export interface LogLine {
  /** Its number in the whole log, counted from 1. */
  n: number;
  /** The clock time of a leading "[YYYY-MM-DD hh:mm:ss]" stamp, which the line's text no longer holds. */
  time?: string;
  /** The stamp's date, for the clock time's title. */
  date?: string;
  text: string;
  exception: boolean;
}

/**
 * A log's lines, numbered as in the whole log, with a leading stamp split off and exception lines flagged. Past
 * `cap` lines only the last `cap` are returned, and `omitted` counts the earlier ones.
 */
export function logLines(
  text: string,
  cap: number,
): { lines: LogLine[]; omitted: number } {
  const all = splitLines(text);
  const omitted = Math.max(0, all.length - cap);
  const lines = all.slice(omitted).map((raw, i): LogLine => {
    const stamped = stamp.exec(raw);
    const body = stamped ? stamped[3] : raw;
    return {
      n: omitted + i + 1,
      time: stamped?.[2],
      date: stamped?.[1],
      text: body,
      exception: exceptionLine.test(body),
    };
  });
  return { lines, omitted };
}

export interface LogState {
  status: "pending" | "error" | "success";
  text?: string;
  /** The service's own message, condensed; the section adds "Failed to load output:". */
  error?: string;
  retry: () => void;
  /** A retry is in flight: the Retry button shows it. */
  retrying?: boolean;
}

function lineCount(count: number): string {
  return `${formatInteger(count)} ${count === 1 ? "line" : "lines"}`;
}

function LogRow({ line, stderr }: { line: LogLine; stderr: boolean }) {
  const flagged = stderr && line.exception;
  return (
    <li className="flex min-w-0 gap-2.5 px-3 hover:bg-muted/60">
      <span
        aria-hidden
        className="w-(--log-gutter) min-w-5 shrink-0 text-right text-muted-foreground/60 tabular-nums select-none"
      >
        {line.n}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 wrap-break-word whitespace-pre-wrap",
          flagged ? "font-semibold text-destructive" : "text-foreground/90",
        )}
      >
        {line.time !== undefined && (
          <time
            dateTime={`${line.date ?? ""}T${line.time}`}
            title={`${line.date ?? ""} ${line.time}`}
            className="mr-2 text-muted-foreground"
          >
            {line.time}
          </time>
        )}
        {line.text}
      </span>
    </li>
  );
}

/** One measurement of a log's whole height, kept with the text it was taken for. */
interface Measured {
  text: string;
  tall: boolean;
}

function LogBody({
  title,
  open,
  text,
  parsed,
  downloadName,
  all,
  onAll,
  tall,
  onMeasured,
}: {
  title: string;
  /** The section is open: a closed one's list is hidden and measures nothing. */
  open: boolean;
  text: string;
  parsed: { lines: LogLine[]; omitted: number };
  downloadName: string;
  all: boolean;
  onAll: () => void;
  /** Whether the whole log is taller than 320 px; `null` until it is measured. */
  tall: boolean | null;
  onMeasured: (measured: Measured) => void;
}) {
  const { lines, omitted } = parsed;
  const listRef = useRef<HTMLOListElement>(null);
  // A log of 16 lines or fewer is measured once it is drawn whole in an open section, before that
  // paint; the panel has measured its opening height by then, so one that wraps past 320 px still
  // eases to the whole list and then snaps to the compacted one. The list stays mounted while
  // the section is closed, so this runs again when it opens.
  useLayoutEffect(() => {
    const list = listRef.current;
    // A list in a hidden panel measures 0: wait for a real height rather than record "short".
    if (!open || !list || tall !== null || list.scrollHeight === 0) return;
    onMeasured({ text, tall: list.scrollHeight > maxLogHeight });
  }, [open, tall, text, onMeasured]);
  const compact = tall === true && !all;
  const hidden = compact ? Math.max(0, lines.length - tailLines) : 0;
  const shown = lines.slice(hidden);
  const stderr = title === "Error output";
  // The number column fits the largest number drawn (a capped 100k-line log draws six digits).
  const gutter = `${String(String(lines[lines.length - 1]?.n ?? 1).length)}ch`;
  return (
    <div className="pb-2.5" style={{ "--log-gutter": gutter } as CSSProperties}>
      {omitted > 0 && (
        <p className="flex items-center gap-2.5 px-3 py-0.5 text-2xs text-muted-foreground">
          <span className="w-(--log-gutter) min-w-5 shrink-0 font-mono" />
          <span>
            {formatInteger(omitted)} earlier {omitted === 1 ? "line" : "lines"}{" "}
            are not shown.{" "}
            {/* The section holds the whole text (Copy copies it); the job page shows only its last 64 KB, so
                the earlier lines are saved from here. */}
            <Button
              variant="link"
              size="text"
              onClick={() => {
                downloadBlob(
                  new Blob([text], { type: "text/plain;charset=utf-8" }),
                  downloadName,
                );
              }}
            >
              Download full log
            </Button>
          </span>
        </p>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={onAll}
          className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-0.5 text-left text-2xs text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <span
            aria-hidden
            className="flex w-(--log-gutter) min-w-5 shrink-0 justify-end font-mono"
          >
            <ChevronsUpDown className="size-3" />
          </span>
          {formatInteger(hidden)} earlier {hidden === 1 ? "line" : "lines"}
        </button>
      )}
      <ol
        ref={listRef}
        aria-label={title}
        className="scrollbar-themed max-h-80 overflow-y-auto font-mono text-2xs leading-5"
      >
        {shown.map((line) => (
          <LogRow key={line.n} line={line} stderr={stderr} />
        ))}
      </ol>
    </div>
  );
}

/**
 * A job's stdout or stderr as one panel section: the title with its line count, copy and expand at the header's
 * right end, and the lines under it, each with a quiet number and a shortened timestamp. The caller owns whether
 * the section is open and reads the log only while it is, so this stays presentational. A log that fits in 320 px
 * is shown whole; a taller one is compacted to its last four lines (a button shows the rest). Past 2,000 lines
 * only the last 2,000 are drawn, with a button that saves the whole log as a text file.
 */
export function LogSection({
  title,
  open,
  onOpenChange,
  state,
  downloadName,
}: {
  title: "Standard output" | "Error output";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: LogState;
  /** The file name "Download full log" saves the whole text under. */
  downloadName: string;
}) {
  const [all, setAll] = useState(false);
  const [measured, setMeasured] = useState<Measured | null>(null);
  // The list is drawn from the section's first open in this mount on: a section never opened
  // draws nothing, even with its text cached, and a closed one keeps its lines for its exit.
  const [wasOpened, setWasOpened] = useState(open);
  if (open && !wasOpened) setWasOpened(true);
  const text = state.status === "success" ? state.text : undefined;
  const hasText = text !== undefined && text !== "";
  const parsed = hasText ? logLines(text, maxDrawnLines) : undefined;
  const tall =
    parsed === undefined
      ? null
      : parsed.lines.length > surelyTallLines
        ? true
        : measured !== null && measured.text === text
          ? measured.tall
          : null;
  const total = parsed ? parsed.lines.length + parsed.omitted : 0;
  // "All" is the drawn lines: past the cap the rest is in the downloaded log.
  const expandLabel = all
    ? `Show the last ${String(tailLines)} lines`
    : `Show all ${formatInteger(parsed?.lines.length ?? 0)} lines`;

  return (
    <PanelSection
      title={title}
      open={open}
      onOpenChange={onOpenChange}
      icon={
        title === "Error output" ? (
          <TriangleAlert
            aria-hidden
            className="size-3.5 shrink-0 text-destructive"
          />
        ) : undefined
      }
      meta={hasText ? lineCount(total) : undefined}
      action={
        hasText ? (
          <>
            {open && tall === true && (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={expandLabel}
                aria-pressed={all}
                title={expandLabel}
                onClick={() => {
                  setAll(!all);
                }}
              >
                {all ? <Minimize2 /> : <Maximize2 />}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Copy ${title.toLowerCase()}`}
              title={`Copy ${title.toLowerCase()}`}
              onClick={() => {
                copyText(title, text);
              }}
            >
              <Copy />
            </Button>
          </>
        ) : undefined
      }
    >
      {state.status === "pending" ? (
        <div className="flex flex-col gap-1.5 px-3 pt-1 pb-3">
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-3/4" />
        </div>
      ) : state.status === "error" ? (
        <div role="alert" className="grid justify-items-start gap-2 px-3 pb-3">
          <p className="text-xs text-destructive">
            <span className="font-medium">Failed to load output: </span>
            {state.error}
          </p>
          <QueryRetryButton
            retrying={state.retrying ?? false}
            onRetry={state.retry}
          />
        </div>
      ) : parsed ? (
        // Kept while the section closes (the collapsible hides it), so the lines stay while the
        // panel plays its exit.
        open || wasOpened ? (
          <LogBody
            title={title}
            open={open}
            text={text ?? ""}
            parsed={parsed}
            downloadName={downloadName}
            all={all}
            onAll={() => {
              setAll(true);
            }}
            tall={tall}
            onMeasured={setMeasured}
          />
        ) : null
      ) : hasText ? null : (
        <p className="px-3 pb-3 text-xs text-muted-foreground italic">
          No output
        </p>
      )}
    </PanelSection>
  );
}
