import type {
  VaxpipeRunSnapshot,
  VaxpipeRunSummary,
} from "@/lib/vaxpipe/gowe-types";

export function runSummary(
  overrides: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSummary {
  return {
    id: "sub_root",
    state: "RUNNING",
    normalizedState: "RUNNING",
    workflowName: "vaxpipe",
    sample: "sample-a",
    createdAt: "2026-12-02T10:00:00Z",
    completedAt: null,
    wallSeconds: null,
    outputDestination: null,
    outputState: null,
    error: null,
    ...overrides,
  };
}

export function runSnapshot(
  overrides: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSnapshot {
  return {
    run: runSummary(overrides),
    progress: {
      total: 4,
      completed: 1,
      failed: 0,
      skipped: 0,
      running: 1,
      finished: 1,
      percent: 25,
      runningStepIds: ["consensus"],
    },
    steps: [],
  };
}
