import { flushSync } from "react-dom";
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type Rect,
} from "@tanstack/react-virtual";
import { gridRowHeightPx, type GridDensity } from "@/lib/grid/density";
import type {
  FileTableWindow,
  FileTableWindowEngine,
  FileTableWindowEngineProps,
} from "./file-table-window";

/**
 * FileTable's virtualizer: TanStack Virtual's `Virtualizer`, driven by
 * FileTable's body (`FileTableWindowBody`) through this engine rather than
 * through `useVirtualizer`, so the body's hooks stay the same when it arrives
 * and the caller's rows keep their elements. Only a dynamic import reaches
 * this file, so TanStack Virtual stays out of a route's first load.
 *
 * It does what `useVirtualizer` does (`useVirtualizerBase` in
 * @tanstack/react-virtual 3.14.26, the code to re-check on an upgrade of
 * either package): options set on every render, `_didMount` once and
 * `_willUpdate` after every commit (its result is the effect's cleanup), and a
 * re-render (synchronous for a synchronous change) whenever the window moves.
 */
export function createFileTableWindowEngine(
  render: () => void,
): FileTableWindowEngine {
  let virtualizer: Virtualizer<HTMLDivElement, Element> | null = null;
  // Where the region was when the virtualizer was made: the body drew the
  // first rows until then, maybe scrolled, so the first window is the one in view.
  let initialOffset = 0;
  let initialRect: Rect | undefined;
  let measuredDensity: GridDensity | null = null;
  // virtual-core rebuilds its measurements, and so the window, whenever
  // `getItemKey` changes, so a new one is made only for new rows.
  let keyedRows: FileTableWindowEngineProps["rows"] | null = null;
  let getItemKey = (index: number): string | number => index;
  let lastWindow: FileTableWindow | null = null;

  function setOptions({
    rows,
    scrollElement,
    headerHeight,
    density,
    leadingRowCount,
  }: FileTableWindowEngineProps) {
    const rowHeight = gridRowHeightPx[density];
    if (rows !== keyedRows) {
      keyedRows = rows;
      getItemKey = (index) => rows[index]?.id ?? index;
    }
    const scrollMargin = headerHeight + leadingRowCount * rowHeight;
    const options = {
      count: rows.length,
      getScrollElement: () => scrollElement,
      estimateSize: () => rowHeight,
      overscan: 10,
      getItemKey,
      // The list starts below the header and the leading rows; a row scrolled
      // to stops below the header rather than under it.
      scrollMargin,
      scrollPaddingStart: headerHeight,
      initialOffset,
      initialRect,
      observeElementRect,
      observeElementOffset,
      scrollToFn: elementScroll,
      onChange: (_instance: unknown, sync: boolean) => {
        if (sync) flushSync(render);
        else render();
      },
    };
    if (virtualizer) virtualizer.setOptions(options);
    else virtualizer = new Virtualizer(options);
    return { virtualizer, scrollMargin };
  }

  return {
    window(props) {
      if (!virtualizer && props.scrollElement) {
        initialOffset = props.scrollElement.scrollTop;
        initialRect = {
          width: props.scrollElement.clientWidth,
          height: props.scrollElement.clientHeight,
        };
      }
      const { virtualizer: current, scrollMargin } = setOptions(props);
      const virtualRows = current.getVirtualItems();
      const totalSize = current.getTotalSize();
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
      if (
        lastWindow?.virtualRows !== virtualRows ||
        lastWindow.paddingTop !== paddingTop ||
        lastWindow.paddingBottom !== paddingBottom
      ) {
        lastWindow = { virtualRows, paddingTop, paddingBottom };
      }
      return lastWindow;
    },
    mount() {
      return virtualizer?._didMount();
    },
    update({ density }) {
      if (!virtualizer) return undefined;
      // Typed as returning `unknown` (virtual-core declares `void`) so the
      // result can be passed on below.
      const willUpdate: () => unknown = virtualizer._willUpdate;
      const cleanup = willUpdate();
      // `estimateSize` is not among the options virtual-core memoizes its
      // measurements on, so a density change has to drop them itself.
      if (measuredDensity !== null && measuredDensity !== density) {
        virtualizer.measure();
      }
      measuredDensity = density;
      // virtual-core 3.19.11's `_willUpdate` returns nothing, but
      // `useVirtualizerBase` hands its result to React as the effect's
      // cleanup, so a version that returns one is cleaned up here too.
      return typeof cleanup === "function" ? (cleanup as () => void) : undefined;
    },
    scrollToRow(index) {
      if (!virtualizer) return;
      if (index < 0) virtualizer.scrollToOffset(0);
      else virtualizer.scrollToIndex(index, { align: "auto" });
    },
  };
}
