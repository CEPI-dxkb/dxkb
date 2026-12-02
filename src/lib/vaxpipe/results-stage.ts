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
  const completedMs =
    run.completedAt === null ? Number.NaN : Date.parse(run.completedAt);
  return Number.isFinite(completedMs) && nowMs - completedMs >= deliveryWindowMs
    ? "delivery-slow"
    : "delivering";
}
