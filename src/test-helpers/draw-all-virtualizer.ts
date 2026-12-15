/**
 * A `@tanstack/react-virtual` mock whose `useVirtualizer` draws every item, as
 * the DataTable tests' does: jsdom lays nothing out (`clientHeight` 0), so the
 * real virtualizer draws none. Items start at the `scrollMargin` passed in, as
 * real ones do, and the scroll calls do nothing. For tests that render a
 * virtualized table's rows (a FileTable's, through Jobs or Workspace):
 *
 * vi.mock("@tanstack/react-virtual", async () =>
 *   (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
 * );
 */
export function drawAllVirtualizerMock() {
  return {
    useVirtualizer: ({
      count,
      estimateSize,
      scrollMargin = 0,
    }: {
      count: number;
      estimateSize: (index: number) => number;
      scrollMargin?: number;
    }) => {
      const size = estimateSize(0);
      return {
        getVirtualItems: () =>
          Array.from({ length: count }, (_, index) => ({
            index,
            key: index,
            lane: 0,
            size,
            start: scrollMargin + index * size,
            end: scrollMargin + (index + 1) * size,
          })),
        getTotalSize: () => count * size,
        measure: () => undefined,
        scrollToIndex: () => undefined,
        scrollToOffset: () => undefined,
      };
    },
  };
}
