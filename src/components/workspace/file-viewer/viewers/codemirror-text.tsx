"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { EditorView } from "@codemirror/view";
import { RotateCw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatUserFacingErrorMessage } from "@/lib/utils";
import type { TextEditorOptions } from "./codemirror-loader";

type CodeMirrorModule = typeof import("./codemirror-loader");

/** Pixels from the bottom that still count as "at the bottom", so a rounding gap does not stop following. */
export const followThresholdPx = 16;

/** The `.cm-editor` box of an editor that grows with its text (`fit`, `compact`): the height at which it starts to scroll. */
const fitEditorClasses = {
  fit: "max-h-128",
  compact: "max-h-64",
} as const;

// CodeMirror loads on the first text that shows, once for the page, and stays out of the initial bundle. The load is
// module-level on purpose (a dynamic import() inside a component makes the React Compiler skip it) and is read
// through `useSyncExternalStore`, so every editor waiting on it mounts when it lands and a server render (which never
// loads it) hydrates as "loading".
type LoadState =
  | { status: "loading" }
  | { status: "ready"; codeMirror: CodeMirrorModule }
  | { status: "failed"; error: unknown };

const loadingState: LoadState = { status: "loading" };
let loadState: LoadState = loadingState;
let pendingLoad: Promise<void> | null = null;
const loadListeners = new Set<() => void>();

function subscribeToLoad(listener: () => void): () => void {
  loadListeners.add(listener);
  return () => {
    loadListeners.delete(listener);
  };
}

function currentLoadState(): LoadState {
  return loadState;
}

function serverLoadState(): LoadState {
  return loadingState;
}

function setLoadState(next: LoadState): void {
  loadState = next;
  for (const listener of loadListeners) listener();
}

async function importCodeMirror(): Promise<CodeMirrorModule> {
  const codeMirror = await import("./codemirror-loader");
  await codeMirror.loadTextRuntime();
  return codeMirror;
}

function loadCodeMirror(): void {
  if (loadState.status === "ready" || pendingLoad) return;
  if (loadState.status === "failed") setLoadState(loadingState);
  pendingLoad = importCodeMirror().then(
    (codeMirror) => {
      pendingLoad = null;
      setLoadState({ status: "ready", codeMirror });
    },
    (error: unknown) => {
      pendingLoad = null;
      setLoadState({ status: "failed", error });
    },
  );
}

function isNearBottom(element: HTMLElement): boolean {
  return (
    element.scrollHeight - element.scrollTop - element.clientHeight <=
    followThresholdPx
  );
}

/** Mounts the editor in `host` and returns its teardown, which destroys it. */
function mountEditor(
  codeMirror: CodeMirrorModule,
  host: HTMLElement,
  options: TextEditorOptions,
  onMount: (view: EditorView | null) => void,
): () => void {
  const view = codeMirror.createTextEditor(host, options);
  onMount(view);
  // The end of a log is where it says how the job went (or what it is doing now): open there.
  codeMirror.scrollToEnd(view);
  return () => {
    onMount(null);
    codeMirror.destroyTextEditor(view);
  };
}

/**
 * Shows `next` where the editor shows `previous`, and keeps to the end if the reader is there. Where the reader is
 * comes from the scroller itself, read before the text changes: a scroll's event may not have run yet.
 */
function showText(
  codeMirror: CodeMirrorModule,
  view: EditorView,
  previous: string,
  next: string,
): void {
  if (next === previous) return;
  const follow = isNearBottom(view.scrollDOM);
  codeMirror.replaceText(view, previous, next);
  if (follow) codeMirror.scrollToEnd(view);
}

/** Wraps the editor's lines or not, and keeps to the end if the reader is there (read before the lines reflow). */
function showWrapped(
  codeMirror: CodeMirrorModule,
  view: EditorView,
  wrap: boolean,
): void {
  const follow = isNearBottom(view.scrollDOM);
  codeMirror.setLineWrapping(view, wrap);
  if (follow) codeMirror.scrollToEnd(view);
}

export interface CodeMirrorTextProps {
  /** The text to show. A text that only grew gains just its new tail. */
  text: string;
  /** What the text is ("Standard output"): the region and the text box are named "<label> log" unless `name` is given. */
  label: string;
  /**
   * The region's and the text box's accessible name when the text is not a log (the job's parameters as JSON read
   * "Parameters JSON"). Default: "<label> log".
   */
  name?: string;
  /** Wrap long lines; turning it on or off reflows the editor in place. */
  wrap: boolean;
  /**
   * The line number of the text's first line (default 1). A text that starts partway into a log (a tail that dropped
   * its first lines) passes the number of its first line in the whole log, so the gutter stays true; a change
   * renumbers the editor in place.
   */
  firstLine?: number;
  /**
   * `fill` (default): the editor fills the box its parent gives it, which needs a definite height (in a flex column,
   * pass `className="min-h-0 flex-1"`). `fit`: it grows with its text up to 32rem, then scrolls. `compact`: the same,
   * but it scrolls from 16rem, for an excerpt that sits among other content (a failed job's last lines of error
   * output).
   */
  size?: "fill" | "fit" | "compact";
  /** Classes for the region's box in its parent. */
  className?: string;
}

/**
 * A read-only text, such as a job's log, in the workspace file viewer's CodeMirror editor (the same theme and look as
 * `CodeMirrorViewer` on a JSON file, which reads a workspace file instead: its JSON colors, a fold gutter and line
 * numbers, the last two `aria-hidden` and so decorative for a screen reader), inside a named region that a screen
 * reader does not read aloud as it changes. Plain lines stay plain; a bracketed block in the text (JSON or a dump that
 * is not, such as Python's or Perl's) is colored and folds. It opens at the end of the text and keeps to
 * the end as the text grows, until the reader scrolls up (back at the bottom, it follows again).
 */
export function CodeMirrorText({
  text,
  label,
  name,
  wrap,
  firstLine = 1,
  size = "fill",
  className,
}: CodeMirrorTextProps) {
  const accessibleName = name ?? `${label} log`;
  const load = useSyncExternalStore(
    subscribeToLoad,
    currentLoadState,
    serverLoadState,
  );
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // The latest props, for an editor mounted after they arrived, and the text the editor shows.
  const textRef = useRef(text);
  const shownRef = useRef(text);
  const wrapRef = useRef(wrap);
  const firstLineRef = useRef(firstLine);
  const nameRef = useRef(accessibleName);

  useEffect(() => {
    if (load.status === "loading") loadCodeMirror();
  }, [load]);

  // These four run before the mount below, so an editor mounted in the same commit starts from the latest props.
  useLayoutEffect(() => {
    textRef.current = text;
    const view = viewRef.current;
    if (!view || load.status !== "ready") return;
    showText(load.codeMirror, view, shownRef.current, text);
    shownRef.current = text;
  }, [load, text]);

  // A new name renames the text box in place: rebuilding the editor would drop a reader's focus and place.
  useLayoutEffect(() => {
    nameRef.current = accessibleName;
    const view = viewRef.current;
    if (!view || load.status !== "ready") return;
    load.codeMirror.setLabel(view, accessibleName);
  }, [load, accessibleName]);

  useLayoutEffect(() => {
    firstLineRef.current = firstLine;
    const view = viewRef.current;
    if (!view || load.status !== "ready") return;
    load.codeMirror.setFirstLine(view, firstLine);
  }, [load, firstLine]);

  useLayoutEffect(() => {
    wrapRef.current = wrap;
    const view = viewRef.current;
    if (!view || load.status !== "ready") return;
    showWrapped(load.codeMirror, view, wrap);
  }, [load, wrap]);

  // A layout effect, so an editor for a page that already loaded CodeMirror (the second log tab) is in place before
  // the first paint instead of a frame later.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || load.status !== "ready") return;
    shownRef.current = textRef.current;
    return mountEditor(
      load.codeMirror,
      host,
      {
        text: textRef.current,
        label: nameRef.current,
        wrap: wrapRef.current,
        firstLine: firstLineRef.current,
        editorClass: size === "fill" ? undefined : fitEditorClasses[size],
      },
      (view) => {
        viewRef.current = view;
      },
    );
  }, [load, size]);

  return (
    <div
      role="region"
      aria-label={accessibleName}
      // A screen reader must not read a growing log aloud.
      aria-live="off"
      aria-busy={load.status === "loading" || undefined}
      className={cn(
        "relative has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-focus-visible:ring-inset",
        size === "fill" && "size-full",
        className,
      )}
    >
      {/* CodeMirror owns this element's children; React renders none. */}
      <div
        ref={hostRef}
        className={size === "fill" ? "absolute inset-0" : undefined}
      />
      {load.status === "loading" && (
        <div aria-hidden="true" className="grid gap-2 px-4 py-3">
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3.5 w-2/5" />
        </div>
      )}
      {load.status === "failed" && (
        <div className="p-3">
          <Alert variant="destructive">
            <AlertTitle>Could not load the text viewer</AlertTitle>
            <AlertDescription>
              <p>
                {formatUserFacingErrorMessage(
                  load.error,
                  "The viewer's code did not load.",
                )}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadCodeMirror}
              >
                <RotateCw data-icon="inline-start" aria-hidden="true" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  );
}
