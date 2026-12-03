import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import { deliveryWindowMs } from "@/lib/vaxpipe/results-stage";

/** The runs list the run page links back to (Task 7 builds it). */
export const vaxpipeRunsPath = "/services/vaxpipe/runs";

/** "sub_" and the first 8 characters of the uuid: enough to tell two runs apart by ear. */
export function shortRunId(id: string): string {
  return id.slice(0, 12);
}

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

/** A COMPLETED run whose files GoWe may still be copying: the results stage moves on with the clock. */
export function awaitsDelivery(run: VaxpipeRunSummary | undefined): boolean {
  return (
    run?.normalizedState === "COMPLETED" &&
    run.outputState !== "delivered" &&
    run.outputState !== "upload_failed"
  );
}

/**
 * When a COMPLETED run's delivery window ends (epoch ms): from then on
 * `resultsStage` no longer changes with the clock, so a ticker can stop.
 * `undefined` without a usable `completedAt` (such a run stays "delivering").
 */
export function deliveryDeadlineMs(
  run: VaxpipeRunSummary | undefined,
): number | undefined {
  const completedMs = run?.completedAt ? Date.parse(run.completedAt) : Number.NaN;
  return Number.isFinite(completedMs) ? completedMs + deliveryWindowMs : undefined;
}
