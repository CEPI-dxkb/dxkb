import { preloadFileTableVirtualizer } from "@/components/shared/file-table-window";

/**
 * FileTable loads its virtualizer on demand and draws the first 100 rows until it arrives.
 * Called at the top level of a test file that renders a FileTable (directly, or through Jobs or
 * Workspace), it loads the virtualizer before the first test, so every test virtualizes from its
 * first render and none switches at a moment the test does not choose (until the switch, a test of
 * the window sees the plain phase's rows, and one with `drawAllVirtualizerMock()` at most 100).
 * The plain phase and the switch have their own tests
 * (`src/components/shared/__tests__/file-table-lazy-body.test.tsx`).
 */
export function preloadFileTableBody(): void {
  beforeAll(() => preloadFileTableVirtualizer());
}
