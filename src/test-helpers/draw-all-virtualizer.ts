/**
 * A `@tanstack/react-virtual` mock whose `Virtualizer` (the class `file-table-virtualizer.ts`
 * drives) draws every item, because jsdom lays nothing out (`clientHeight` 0) and the real one
 * draws none. Scroll calls do nothing; install it at the top of the test file, beside `preloadFileTableBody()`:
 *
 * ```ts
 * vi.mock("@tanstack/react-virtual", async () =>
 *   (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
 * );
 * ```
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
