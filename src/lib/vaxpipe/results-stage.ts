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
 * GoWe marks a run COMPLETED before it copies the outputs to the workspace,
 * then reports `output_state` `uploading` → `delivered` | `upload_failed`
 * (`""` before, and forever without server-side staging). A failed upload
 * flips the run to FAILED with `OUTPUT_STAGING_FAILED` although the science
 * may have succeeded, so that is a delivery failure, not a workflow failure.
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
 * When a COMPLETED run's delivery window ends (epoch ms): `deliveryWindowMs`
 * after `completed_at`. Without one (GoWe left it unset, or sent Go's zero
 * time) the window runs from the latest time the snapshot does know, the
 * creation time plus the run's wall time (or the creation time alone), so a
 * run whose completion time is missing still stops waiting. With no usable
 * time at all it is `-Infinity`: the window counts as over, so nothing polls
 * or ticks for ever.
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
