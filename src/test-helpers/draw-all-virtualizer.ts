/**
 * A `@tanstack/react-virtual` mock whose `Virtualizer` draws every item: jsdom
 * lays nothing out (`clientHeight` 0), so the real virtualizer draws none.
 * Items start at the `scrollMargin` passed in, as real ones do, and the scroll
 * calls do nothing. For tests that render a FileTable's rows (through Jobs or
 * Workspace), whose virtualizer (`file-table-virtualizer.ts`) drives
 * TanStack Virtual's `Virtualizer` class:
 *
 * vi.mock("@tanstack/react-virtual", async () =>
 *   (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
 * );
 */
export function drawAllVirtualizerMock() {
  interface Options {
    count: number;
    estimateSize: (index: number) => number;
    scrollMargin?: number;
  }

  class Virtualizer {
    options: Options;

    constructor(options: Options) {
      this.options = options;
    }

    setOptions(options: Options) {
      this.options = options;
    }

    getVirtualItems() {
      const { count, estimateSize, scrollMargin = 0 } = this.options;
      const size = estimateSize(0);
      return Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        lane: 0,
        size,
        start: scrollMargin + index * size,
        end: scrollMargin + (index + 1) * size,
      }));
    }

    getTotalSize() {
      return this.options.count * this.options.estimateSize(0);
    }

    _didMount() {
      return () => undefined;
    }

    _willUpdate() {
      return undefined;
    }

    measure() {
      return undefined;
    }

    scrollToIndex() {
      return undefined;
    }

    scrollToOffset() {
      return undefined;
    }
  }

  return {
    Virtualizer,
    elementScroll: () => undefined,
    observeElementOffset: () => () => undefined,
    observeElementRect: () => () => undefined,
  };
}
