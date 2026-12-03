import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";

/** The runs list the run page links back to (Task 7 builds it). */
export const vaxpipeRunsPath = "/services/vaxpipe/runs";

const clockFormat = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** "14:03:09" in the viewer's time zone. */
export function formatClockTime(ms: number): string {
  return clockFormat.format(ms);
}

/**
 * The workspace folder page for a GoWe `ws://` destination. GoWe writes
 * `ws:///user@realm/home/…` (three slashes); a two-slash form resolves the
 * same, because the path parser drops the leading slash.
 */
export function outputFolderHref(destination: string): string {
  return buildFolderHref(destination.replace(/^ws:\/\//, ""));
}
