import type { VaxpipeRunSummary } from "../gowe-types";
import { buildRunSnapshot } from "../run-progress";
import {
  deliveryDeadlineOf,
  deliveryWindowMs,
  resultsStage,
} from "../results-stage";

const completedAt = "2026-12-01T10:00:00Z";
const completedMs = Date.parse(completedAt);
const minute = 60 * 1000;

function summary(overrides: Partial<VaxpipeRunSummary>): VaxpipeRunSummary {
  return {
    id: "sub_root",
    state: "COMPLETED",
    normalizedState: "COMPLETED",
    workflowName: "vaxpipe",
    sample: "3ft7",
    createdAt: "2026-12-01T09:00:00Z",
    completedAt,
    wallSeconds: 3600,
    outputDestination: "ws:///user@bvbrc/home/Vaxpipe/3ft7",
    outputState: null,
    error: null,
    ...overrides,
  };
}

describe("resultsStage", () => {
  it("is fifteen minutes long", () => {
    expect(deliveryWindowMs).toBe(15 * minute);
  });

  it("is ready once a completed run is delivered", () => {
    expect(resultsStage(summary({ outputState: "delivered" }), completedMs)).toBe("ready");
  });

  it("is delivering while uploading inside the window", () => {
    expect(
      resultsStage(summary({ outputState: "uploading" }), completedMs + minute),
    ).toBe("delivering");
  });

  it("is slow once the window has passed without delivery", () => {
    const blank = buildRunSnapshot(
      { state: "COMPLETED", completed_at: completedAt, output_state: "" },
      null,
    ).run;

    expect(blank.outputState).toBeNull();
    expect(resultsStage(blank, completedMs + 16 * minute)).toBe("delivery-slow");
    expect(resultsStage(summary({ outputState: null }), completedMs + 16 * minute)).toBe(
      "delivery-slow",
    );
    expect(
      resultsStage(summary({ outputState: "uploading" }), completedMs + deliveryWindowMs),
    ).toBe("delivery-slow");
    expect(
      resultsStage(summary({ outputState: "uploading" }), completedMs + deliveryWindowMs - 1),
    ).toBe("delivering");
  });

  it("runs the window from the creation time plus the wall time when the completion time is unknown", () => {
    // Created 09:00, ran 3600 s: the window runs from 10:00, as with completed_at.
    for (const missing of [null, "garbage"]) {
      const run = summary({ completedAt: missing, outputState: "uploading" });
      expect(resultsStage(run, completedMs + deliveryWindowMs - 1)).toBe(
        "delivering",
      );
      expect(resultsStage(run, completedMs + deliveryWindowMs)).toBe(
        "delivery-slow",
      );
    }
  });

  it("runs the window from the creation time alone when the wall time is unknown too", () => {
    const createdMs = Date.parse("2026-12-01T09:00:00Z");
    const run = summary({ completedAt: null, wallSeconds: null });

    expect(resultsStage(run, createdMs + deliveryWindowMs - 1)).toBe(
      "delivering",
    );
    expect(resultsStage(run, createdMs + deliveryWindowMs)).toBe(
      "delivery-slow",
    );
  });

  it("does not stay delivering for ever when GoWe sent Go's zero time for completed_at", () => {
    const run = buildRunSnapshot(
      {
        state: "COMPLETED",
        created_at: "2026-12-01T09:00:00Z",
        completed_at: "0001-01-01T00:00:00Z",
        output_state: "uploading",
      },
      null,
    ).run;

    expect(run.completedAt).toBeNull();
    expect(resultsStage(run, Date.parse("2026-12-01T09:20:00Z"))).toBe(
      "delivery-slow",
    );
  });

  it("is slow at once for a COMPLETED run with no usable time at all", () => {
    const run = summary({ completedAt: null, createdAt: null });

    expect(deliveryDeadlineOf(run)).toBe(Number.NEGATIVE_INFINITY);
    expect(resultsStage(run, completedMs)).toBe("delivery-slow");
  });

  it("reports a failed workspace upload as a delivery failure", () => {
    expect(
      resultsStage(
        summary({
          state: "FAILED",
          normalizedState: "FAILED",
          error: {
            code: "OUTPUT_STAGING_FAILED",
            message: "workspace output upload failed",
            stepId: null,
            taskId: null,
            exitCode: null,
            stderr: null,
          },
        }),
        completedMs,
      ),
    ).toBe("delivery-failed");
    expect(
      resultsStage(
        summary({ state: "FAILED", normalizedState: "FAILED", outputState: "upload_failed" }),
        completedMs,
      ),
    ).toBe("delivery-failed");
  });

  it("is none for a workflow failure, a cancelled or an active run", () => {
    const stepFailure = summary({
      state: "FAILED",
      normalizedState: "FAILED",
      error: {
        code: "TASK_FAILED",
        message: "step esm failed",
        stepId: "esm",
        taskId: "t_esm",
        exitCode: 1,
        stderr: "boom",
      },
    });

    expect(resultsStage(stepFailure, completedMs)).toBe("none");
    expect(
      resultsStage(summary({ state: "CANCELLED", normalizedState: "CANCELLED" }), completedMs),
    ).toBe("none");
    expect(
      resultsStage(summary({ state: "RUNNING", normalizedState: "RUNNING" }), completedMs),
    ).toBe("none");
    expect(
      resultsStage(
        summary({ state: "RUNNING", normalizedState: "RUNNING", outputState: "upload_failed" }),
        completedMs,
      ),
    ).toBe("none");
    expect(
      resultsStage(summary({ state: "UNKNOWN", normalizedState: null }), completedMs),
    ).toBe("none");
    expect(resultsStage(undefined, completedMs)).toBe("none");
  });
});
