"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Row, RowData } from "@tanstack/react-table";
import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import { gridRowHeightPx, type GridDensity } from "@/lib/grid/density";
import type { FileTableFeatures } from "./file-table";

export interface FileTableWindow {
  /** The data rows to draw, by index into `useFileTableBody().rows`. */
  virtualRows: VirtualItem[];
  /** Height of the rows above the window (`FileTableSpacer edge="top"`). */
  paddingTop: number;
  /** Height of the rows below the window (`FileTableSpacer edge="bottom"`). */
  paddingBottom: number;
}

const FileTableWindowContext = createContext<FileTableWindow | null>(null);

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

interface FileTableVirtualBodyProps<T extends RowData> {
  rows: Row<FileTableFeatures, T>[];
  scrollElement: HTMLDivElement | null;
  headerRef: RefObject<HTMLTableSectionElement | null>;
  density: GridDensity;
  /** Rows the caller draws above the data rows, one row height each. */
  leadingRowCount: number;
  /** Set to this body's scroll function while it is mounted. */
  scrollToRowRef: RefObject<FileTableScrollToRow | null>;
  children: ReactNode;
}

/**
 * FileTable's virtualizer, in its own component (and file) because
 * useVirtualizer cannot be compiled: a scroll tick re-renders this body and
 * the window's consumers, never the compiled FileTable or its header.
 */
export function FileTableVirtualBody<T extends RowData>({
  rows,
  scrollElement,
  headerRef,
  density,
  leadingRowCount,
  scrollToRowRef,
  children,
}: FileTableVirtualBodyProps<T>) {
  "use no memo";
  const rowHeight = gridRowHeightPx[density];

  // The sticky header sits above the rows and covers the top of the region,
  // so it is measured once and again when the density changes. Read after the
  // header's ref attaches: the header comes before the body.
  const [headerHeight, setHeaderHeight] = useState(0);
  useLayoutEffect(() => {
    setHeaderHeight(headerRef.current?.offsetHeight ?? 0);
  }, [density, headerRef]);

  // The list starts below the header and the leading rows; a row scrolled to
  // stops below the header rather than under it.
  const scrollMargin = headerHeight + leadingRowCount * rowHeight;
  // virtual-core rebuilds its measurements, and so the window, whenever
  // `getItemKey` changes, so it is kept while the rows are. A ref would keep
  // it for good, but then new rows of the same count would keep the old keys.
  const getItemKey = useCallback(
    (index: number) => rows[index]?.id ?? index,
    [rows],
  );
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => rowHeight,
    overscan: 10,
    getItemKey,
    scrollMargin,
    scrollPaddingStart: headerHeight,
  });

  // `estimateSize` is not among the options virtual-core memoizes its
  // measurements on, so a density change has to drop them itself.
  const measuredDensityRef = useRef(density);
  useLayoutEffect(() => {
    if (measuredDensityRef.current === density) return;
    measuredDensityRef.current = density;
    rowVirtualizer.measure();
  });

  // One scroll function for the body's life, reading the latest virtualizer.
  const virtualizerRef = useRef(rowVirtualizer);
  useLayoutEffect(() => {
    virtualizerRef.current = rowVirtualizer;
  });
  useLayoutEffect(() => {
    scrollToRowRef.current = (index) => {
      if (index < 0) virtualizerRef.current.scrollToOffset(0);
      else virtualizerRef.current.scrollToIndex(index, { align: "auto" });
    };
    return () => {
      scrollToRowRef.current = null;
    };
  }, [scrollToRowRef]);

  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalSize = rowVirtualizer.getTotalSize();
  const first = virtualRows.at(0);
  const last = virtualRows.at(-1);
  // Item offsets include the scroll margin; the total size does not.
  const paddingTop = first ? Math.max(0, first.start - scrollMargin) : 0;
  const paddingBottom = last
    ? Math.max(0, totalSize - (last.end - scrollMargin))
    : 0;
  // Kept while the window holds: with `getItemKey` stable, a re-render with
  // the same rows (the scrolling flag flips, a parent re-renders) gets the
  // same `virtualRows` from virtual-core, and the consumers the same value.
  const windowValue = useMemo(
    () => ({ virtualRows, paddingTop, paddingBottom }),
    [virtualRows, paddingTop, paddingBottom],
  );

  return (
    <FileTableWindowContext.Provider value={windowValue}>
      {children}
    </FileTableWindowContext.Provider>
  );
}
