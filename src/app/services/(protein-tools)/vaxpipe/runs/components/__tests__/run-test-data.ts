import { summarizeProgress } from "@/lib/vaxpipe/run-progress";
import type {
  VaxpipeRunError,
  VaxpipeRunSnapshot,
  VaxpipeRunSummary,
  VaxpipeStepNode,
  VaxpipeStepState,
  VaxpipeTaskLog,
} from "@/lib/vaxpipe/gowe-types";

export const runId = "sub_root";
export const childId = "sub_root_child";
export const runUrl = `/api/vaxpipe/submissions/${runId}`;
export const cancelUrl = `${runUrl}/cancel`;

export function stepNode(
  stepId: string,
  state: VaxpipeStepState | null,
  overrides: Partial<VaxpipeStepNode> = {},
): VaxpipeStepNode {
  return {
    key: stepId,
    stepId,
    depth: 0,
    state,
    rawState: state ?? "",
    wallSeconds: null,
    taskCount: 1,
    isLeaf: true,
    ownerSubmissionId: runId,
    logTaskId: `task_${stepId}`,
    ...overrides,
  };
}

/**
 * Five leaves: `prepare` done, the `esm_branch` sub-workflow (served by the
 * child submission) with one running and one failed leaf, and two waiting.
 */
export function runningSteps(): VaxpipeStepNode[] {
  return [
    stepNode("prepare", "COMPLETED", { wallSeconds: 40 }),
    stepNode("esm_branch", "RUNNING", { isLeaf: false, logTaskId: null }),
    stepNode("esm_sample", "RUNNING", {
      key: `esm_branch/${childId}/esm_sample`,
      depth: 1,
      ownerSubmissionId: childId,
      logTaskId: "task_child_sample",
    }),
    stepNode("esm_energy", "FAILED", {
      key: `esm_branch/${childId}/esm_energy`,
      depth: 1,
      wallSeconds: 75,
      ownerSubmissionId: childId,
      logTaskId: "task_child_energy",
    }),
    stepNode("collect", "WAITING", { taskCount: 0, logTaskId: null }),
    stepNode("report", "WAITING", { taskCount: 0, logTaskId: null }),
  ];
}

export function runSummary(
  overrides: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSummary {
  return {
    id: runId,
    state: "RUNNING",
    normalizedState: "RUNNING",
    workflowName: "vaxpipe",
    sample: "sample-a",
    createdAt: "2026-12-02T10:00:00Z",
    completedAt: null,
    wallSeconds: null,
    outputDestination: "ws:///e2e@bvbrc/home/Vaxpipe/sample-a",
    outputState: null,
    error: null,
    ...overrides,
  };
}

export function snapshot(
  run: Partial<VaxpipeRunSummary> = {},
  steps: VaxpipeStepNode[] = runningSteps(),
): VaxpipeRunSnapshot {
  return { run: runSummary(run), progress: summarizeProgress(steps), steps };
}

export function completedSteps(): VaxpipeStepNode[] {
  return runningSteps().map((node) => ({
    ...node,
    state: "COMPLETED" as const,
    rawState: "COMPLETED",
  }));
}

/** COMPLETED and delivered to the workspace. */
export function deliveredSnapshot(
  run: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSnapshot {
  return snapshot(
    {
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T10:07:00Z",
      wallSeconds: 420,
      outputState: "delivered",
      ...run,
    },
    completedSteps(),
  );
}

export function runError(
  overrides: Partial<VaxpipeRunError> = {},
): VaxpipeRunError {
  return {
    code: "TASK_FAILED",
    message: "step esm_energy failed with exit code 1",
    stepId: "esm_energy",
    taskId: "task_child_energy",
    exitCode: 1,
    stderr: "Traceback: rosetta crashed",
    ...overrides,
  };
}

/** FAILED in the child's `esm_energy` leaf. */
export function failedSnapshot(
  steps: VaxpipeStepNode[] = runningSteps().map((node) =>
    node.state === "RUNNING" ? { ...node, state: "SKIPPED" as const } : node,
  ),
): VaxpipeRunSnapshot {
  return snapshot(
    {
      state: "FAILED",
      normalizedState: "FAILED",
      completedAt: "2026-12-02T10:05:00Z",
      wallSeconds: 300,
      error: runError(),
    },
    steps,
  );
}

export function taskLog(overrides: Partial<VaxpipeTaskLog> = {}): VaxpipeTaskLog {
  return {
    taskId: "task_child_energy",
    stepId: "esm_energy",
    exitCode: 1,
    stdout: "scoring 20 designs",
    stderr: "Segmentation fault in relax",
    stdoutTruncated: false,
    stderrTruncated: true,
    ...overrides,
  };
}
