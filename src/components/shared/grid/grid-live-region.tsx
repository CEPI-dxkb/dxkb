import { gridLiveMessage, type GridLiveInput } from "@/lib/grid/live-message";

/**
 * A grid's visually hidden live line (`gridLiveMessage`), on the Jobs list and the collections. A
 * background poll keeps its text, so it says nothing. Its own component: formatting the count in
 * the page's hook would let the React Compiler treat the call as a possible change to the rows,
 * which drops the memoization of everything the hook builds after it.
 */
export function GridLiveRegion(props: GridLiveInput) {
  return (
    <span className="sr-only" aria-live="polite">
      {gridLiveMessage(props)}
    </span>
  );
}
