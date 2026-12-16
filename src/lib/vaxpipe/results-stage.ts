import type { VaxpipeRunSummary } from "./gowe-types";

/** Where a run is on its way to showing results. */
export type ResultsStage =
  | "none"
  | "delivering"
  | "delivery-slow"
  | "delivery-failed"
  | "ready";

/** After this, stop auto-polling and offer a manual Refresh. */
export const deliveryWindowMs = 15 * 60 * 1000;

/**
 * GoWe marks a run COMPLETED before it copies the outputs to the workspace, then reports
 * `output_state` `uploading` → `delivered` | `upload_failed` (`""` before, and forever without
 * staging). A failed upload flips the run to FAILED with `OUTPUT_STAGING_FAILED`, a delivery
 * failure and not a workflow one.
 */
export function resultsStage(
  run: VaxpipeRunSummary | undefined,
  nowMs: number,
): ResultsStage {
  const state = run?.normalizedState;
  if (!run || (state !== "COMPLETED" && state !== "FAILED" && state !== "CANCELLED")) {
    return "none";
  }
  if (
    run.error?.code === "OUTPUT_STAGING_FAILED" ||
    run.outputState === "upload_failed"
  ) {
    return "delivery-failed";
  }
  if (state !== "COMPLETED") return "none";
  if (run.outputState === "delivered") return "ready";
  return nowMs >= deliveryDeadlineOf(run) ? "delivery-slow" : "delivering";
}

function timestampMs(value: string | null): number {
  return value === null ? Number.NaN : Date.parse(value);
}

/**
 * When a COMPLETED run's delivery window ends (epoch ms): `deliveryWindowMs` after `completed_at`,
 * or, when that is unset or Go's zero time, after the creation time plus wall time. With no usable
 * time it is `-Infinity`, so the window counts as over and nothing polls or ticks for ever.
 */
export function deliveryDeadlineOf(run: VaxpipeRunSummary): number {
  const completedMs = timestampMs(run.completedAt);
  if (Number.isFinite(completedMs)) return completedMs + deliveryWindowMs;
  const createdMs = timestampMs(run.createdAt);
  if (!Number.isFinite(createdMs)) return Number.NEGATIVE_INFINITY;
  const wallMs =
    run.wallSeconds !== null && Number.isFinite(run.wallSeconds)
      ? Math.max(0, run.wallSeconds) * 1000
      : 0;
  return createdMs + wallMs + deliveryWindowMs;
}
