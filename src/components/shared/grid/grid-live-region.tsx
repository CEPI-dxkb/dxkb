import { gridLiveMessage, type GridLiveInput } from "@/lib/grid/live-message";

/**
 * A grid's visually hidden live line; a background poll keeps its text, so it says nothing. Its own
 * component because formatting the count in the page's hook makes the React Compiler drop the
 * memoization of everything the hook builds after it.
 */
export function GridLiveRegion(props: GridLiveInput) {
  return (
    <span className="sr-only" aria-live="polite">
      {gridLiveMessage(props)}
    </span>
  );
}
