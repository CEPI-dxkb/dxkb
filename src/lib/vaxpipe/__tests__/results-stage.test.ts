import type { VaxpipeRunSummary } from "../gowe-types";
import { buildRunSnapshot } from "../run-progress";
import { deliveryWindowMs, resultsStage } from "../results-stage";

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

  it("is delivering when the completion time is unknown", () => {
    expect(
      resultsStage(summary({ completedAt: null }), completedMs + 60 * minute),
    ).toBe("delivering");
    expect(
      resultsStage(summary({ completedAt: "garbage" }), completedMs + 60 * minute),
    ).toBe("delivering");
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
