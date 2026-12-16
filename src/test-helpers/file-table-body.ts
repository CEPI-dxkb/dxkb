import { preloadFileTableVirtualizer } from "@/components/shared/file-table-window";

/**
 * FileTable draws its first 100 rows until its on-demand virtualizer arrives. Called at the top
 * level of a test file that renders one, this loads it before the first test, so no test switches
 * mid-way and `drawAllVirtualizerMock()` never stops at 100 rows (the switch has its own test,
 * `src/components/shared/__tests__/file-table-lazy-body.test.tsx`).
 */
export function preloadFileTableBody(): void {
  beforeAll(() => preloadFileTableVirtualizer());
}
