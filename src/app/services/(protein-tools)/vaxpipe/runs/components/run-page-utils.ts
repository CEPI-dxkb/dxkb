import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import { deliveryDeadlineOf } from "@/lib/vaxpipe/results-stage";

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
 * When the delivery window ends (epoch ms; `deliveryDeadlineOf`): from then on
 * `resultsStage` no longer changes with the clock, so a ticker can stop.
 * `undefined` for a run that is not waiting for delivery (or not read yet).
 * A run with no usable time at all has a window that is already over
 * (`-Infinity`), so it never ticks.
 */
export function deliveryDeadlineMs(
  run: VaxpipeRunSummary | undefined,
): number | undefined {
  return run !== undefined && awaitsDelivery(run)
    ? deliveryDeadlineOf(run)
    : undefined;
}
