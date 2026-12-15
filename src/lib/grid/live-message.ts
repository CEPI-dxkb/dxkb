import { formatInteger } from "@/lib/number-format";

/** Where a grid's read stands: its first read is in flight, it failed, or it holds rows. */
export type GridLiveStatus = "loading" | "error" | "ready";

export interface GridLiveInput {
  status: GridLiveStatus;
  /** A failed read's Retry is in flight. */
  retrying: boolean;
  /** Another read's rows stand in while this one loads. */
  refreshing: boolean;
  total: number;
  /** The rows a search leaves on the loaded page (it reads only that page); unset without one. */
  searchMatches: number | undefined;
}

function resultCount(count: number, suffix: string): string {
  return `${formatInteger(count)} ${count === 1 ? "result" : "results"}${suffix}`;
}

/**
 * The visually hidden line a screen reader hears as a grid's rows change (a filter, a sort, a
 * page): a new read says it is loading, then its count. A failed read says nothing, leaving its
 * Alert to say what failed, until its Retry runs.
 */
export function gridLiveMessage({
  status,
  retrying,
  refreshing,
  total,
  searchMatches,
}: GridLiveInput): string {
  if (status === "error") return retrying ? "Retrying…" : "";
  if (status === "loading") return "Loading results…";
  if (refreshing) return "Refreshing results…";
  return searchMatches === undefined
    ? resultCount(total, "")
    : resultCount(searchMatches, " on this page");
}
