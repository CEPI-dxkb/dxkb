"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Row, RowData } from "@tanstack/react-table";
import { lazyModule } from "@/lib/lazy-module";
import type { FileTableFeatures } from "./file-table";

/**
 * The window of rows a FileTable body draws, and the body that draws it. The virtualizer chunk
 * loads when a FileTable mounts, so nothing here imports it statically; until it arrives the body
 * draws the first rows through the same caller body, context and spacers.
 */

/** A data row the body draws, by its index into `useFileTableBody().rows`. */
export interface FileTableWindowRow {
  index: number;
}

export interface FileTableWindow {
  /** The data rows to draw, in order. */
  virtualRows: FileTableWindowRow[];
  /** Height of the rows above the window (`FileTableSpacer edge="top"`). */
  paddingTop: number;
  /** Height of the rows below the window (`FileTableSpacer edge="bottom"`). */
  paddingBottom: number;
}

/** Provided by FileTable's body (`FileTableWindowBody`). */
const FileTableWindowContext = createContext<FileTableWindow | null>(
  null,
);

/** The window of data rows a FileTable body draws, between its two spacers. */
export function useFileTableWindow(): FileTableWindow {
  const context = useContext(FileTableWindowContext);
  if (!context) {
    throw new Error("useFileTableWindow must be used within FileTable");
  }
  return context;
}

/** Scrolls a data row into view; a negative index scrolls to the top. */
export type FileTableScrollToRow = (index: number) => void;

interface FileTableWindowBodyProps<T extends RowData> {
  rows: Row<FileTableFeatures, T>[];
  scrollElement: HTMLDivElement | null;
  headerRef: RefObject<HTMLTableSectionElement | null>;
  /** Every row's height in pixels (`fileTableRowHeightPx`). */
  rowHeight: number;
  /** Rows the caller draws above the data rows, one row height each. */
  leadingRowCount: number;
  /** Set to the mounted body's scroll function. */
  scrollToRowRef: RefObject<FileTableScrollToRow | null>;
  children: ReactNode;
}

/** What the virtualizer reads from FileTable's body on each render. */
export interface FileTableWindowEngineProps {
  rows: readonly { id: string }[];
  scrollElement: HTMLDivElement | null;
  /** The sticky header's height: the list starts below it. */
  headerHeight: number;
  /** Every row's height in pixels. */
  rowHeight: number;
  leadingRowCount: number;
}

/** The virtualizer, as `file-table-virtualizer.ts` makes it for one body. */
export interface FileTableWindowEngine {
  /** During render: the window to draw for these props. */
  window(props: FileTableWindowEngineProps): FileTableWindow;
  /** In a layout effect, once: the cleanup for when the body goes. */
  mount(): (() => void) | undefined;
  /**
   * In a layout effect after every commit: follows the region and the row height.
   * Returns what virtual-core's `_willUpdate` returns, as the effect's cleanup.
   */
  update(props: FileTableWindowEngineProps): (() => void) | undefined;
  scrollToRow: FileTableScrollToRow;
}

/**
 * The virtualizer's module; a hydrating client renders the server's plain rows before it switches,
 * so the first render matches the server HTML. A failed load (a replaced chunk after a deploy, a
 * dropped network) draws every row until a later FileTable mount loads it.
 */
const virtualizerModule = lazyModule(() => import("./file-table-virtualizer"));

/**
 * Starts loading the virtualizer once (FileTable calls it on mount), so a later FileTable
 * virtualizes from its first render. The promise settles with the load and never rejects.
 */
export function preloadFileTableVirtualizer(): Promise<void> {
  return virtualizerModule.preload();
}

/**
 * More rows than the tallest viewport holds (100 compact rows are 2,600 px, file-list rows
 * 3,600 px), so the first paint shows every row in view without making a 1,000-row page 1,000 rows
 * of DOM while the chunk loads.
 */
const plainBodyRowLimit = 100;

/**
 * Scrolls a row into view as the virtualizer's `align: "auto"` does: by the
 * least amount that shows it whole below the sticky header, or not at all
 * when it already shows; a negative index scrolls to the top. Every row is one
 * row height, so its place follows from its index.
 */
function scrollRowIntoView(
  element: HTMLElement,
  index: number,
  rowHeight: number,
  leadingRowCount: number,
  headerHeight: number,
) {
  if (index < 0) {
    element.scrollTop = 0;
    return;
  }
  const top = headerHeight + (leadingRowCount + index) * rowHeight;
  const bottom = top + rowHeight;
  if (bottom > element.scrollTop + element.clientHeight) {
    element.scrollTop = Math.max(0, bottom - element.clientHeight);
  } else if (top < element.scrollTop + headerHeight) {
    element.scrollTop = Math.max(0, top - headerHeight);
  }
}

/** What a scroll in the plain phase reads, as of the last commit. */
interface PlainScroll {
  engine: FileTableWindowEngine | null;
  scrollElement: HTMLDivElement | null;
  drawn: number;
  rowHeight: number;
  leadingRowCount: number;
  headerHeight: number;
  /** The region's offset after the plain phase's own last scroll. */
  ownScrollTop: number | null;
}

function scrollPlainRow(latest: PlainScroll, index: number) {
  const element = latest.scrollElement;
  if (!element) return;
  scrollRowIntoView(
    element,
    index,
    latest.rowHeight,
    latest.leadingRowCount,
    latest.headerHeight,
  );
  latest.ownScrollTop = element.scrollTop;
}

function countRender(count: number) {
  return count + 1;
}

/**
 * Draws the first `plainBodyRowLimit` rows until the virtualizer's chunk is in, then the window in
 * view, with the same hooks throughout so the switch keeps row elements (click targets, focus) and
 * the scroll position. Not compiled: the virtualizer is a mutable object read during render.
 */
export function FileTableWindowBody<T extends RowData>({
  rows,
  scrollElement,
  headerRef,
  rowHeight,
  leadingRowCount,
  scrollToRowRef,
  children,
}: FileTableWindowBodyProps<T>) {
  "use no memo";
  const { module: virtualizer, error: loadError } =
    virtualizerModule.useLoad();
  const createEngine = virtualizer?.createFileTableWindowEngine;
  // The sticky header covers the top of the region, so it is measured once and
  // again when the row height (the density or the look) changes. Read after
  // the header's ref attaches: the header comes before the body.
  const [headerHeight, setHeaderHeight] = useState(0);
  useLayoutEffect(() => {
    setHeaderHeight(headerRef.current?.offsetHeight ?? 0);
  }, [rowHeight, headerRef]);
  const [, render] = useReducer(countRender, 0);
  // One virtualizer for the body's life, made when its chunk is in.
  const engine = useMemo(
    () => (createEngine ? createEngine(render) : null),
    [createEngine],
  );

  const rowCount = rows.length;
  const drawn = Math.min(
    rowCount,
    loadError === undefined ? plainBodyRowLimit : Number.POSITIVE_INFINITY,
  );
  // A re-render with as many rows hands the consumers the same window.
  const plainWindow = useMemo<FileTableWindow>(
    () => ({
      virtualRows: Array.from({ length: drawn }, (_, index) => ({ index })),
      paddingTop: 0,
      paddingBottom: (rowCount - drawn) * rowHeight,
    }),
    [drawn, rowCount, rowHeight],
  );
  const engineProps: FileTableWindowEngineProps = {
    rows,
    scrollElement,
    headerHeight,
    rowHeight,
    leadingRowCount,
  };
  const windowValue = engine ? engine.window(engineProps) : plainWindow;

  useLayoutEffect(() => engine?.mount(), [engine]);
  // As `useVirtualizerBase` does, `_willUpdate`'s result is the effect's cleanup.
  useLayoutEffect(() => engine?.update(engineProps));

  // What the scroll function reads, as of the last commit: it runs from
  // handlers and animation frames.
  const latestRef = useRef<PlainScroll>({
    engine,
    scrollElement,
    drawn,
    rowHeight,
    leadingRowCount,
    headerHeight,
    ownScrollTop: null,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      ...latestRef.current,
      engine,
      scrollElement,
      drawn,
      rowHeight,
      leadingRowCount,
      headerHeight,
    };
  });
  // A row asked for that the plain phase does not draw: the virtualizer, or
  // the plain phase once it draws every row (a failed load), scrolls to it.
  const pendingRowRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    scrollToRowRef.current = (index) => {
      const latest = latestRef.current;
      if (latest.engine) {
        latest.engine.scrollToRow(index);
        return;
      }
      if (index >= latest.drawn) {
        pendingRowRef.current = index;
        return;
      }
      pendingRowRef.current = null;
      scrollPlainRow(latest, index);
    };
    return () => {
      scrollToRowRef.current = null;
    };
  }, [scrollToRowRef]);
  // New rows (a folder navigation, a refresh) make the kept row another row.
  useLayoutEffect(() => {
    pendingRowRef.current = null;
  }, [rows]);
  // So does the user scrolling elsewhere before it could be served; a scroll
  // the plain phase made itself leaves it.
  useLayoutEffect(() => {
    if (engine || !scrollElement) return;
    const dropPendingRow = () => {
      if (scrollElement.scrollTop !== latestRef.current.ownScrollTop) {
        pendingRowRef.current = null;
      }
    };
    scrollElement.addEventListener("scroll", dropPendingRow, { passive: true });
    return () => {
      scrollElement.removeEventListener("scroll", dropPendingRow);
    };
  }, [engine, scrollElement]);
  useLayoutEffect(() => {
    const pending = pendingRowRef.current;
    if (pending === null) return;
    if (engine) {
      pendingRowRef.current = null;
      engine.scrollToRow(pending);
    } else if (pending < drawn) {
      pendingRowRef.current = null;
      scrollPlainRow(latestRef.current, pending);
    }
  }, [engine, drawn]);

  return (
    <FileTableWindowContext.Provider value={windowValue}>
      {children}
    </FileTableWindowContext.Provider>
  );
}
