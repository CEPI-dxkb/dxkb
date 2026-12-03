import {
  asNumber,
  asRecord,
  asString,
  asTimestamp,
  normalizeRunState,
  normalizeStepState,
  sampleOf,
  type VaxpipeProgress,
  type VaxpipeRunError,
  type VaxpipeRunSnapshot,
  type VaxpipeRunSummary,
  type VaxpipeStepNode,
  type VaxpipeStepState,
} from "./gowe-types";
import { capLogTail, maxLogChars } from "./format";

/** GoWe nests sub-workflow reports at most 16 levels deep. */
const maxDepth = 16;

const outputStates: readonly NonNullable<VaxpipeRunSummary["outputState"]>[] = [
  "uploading",
  "delivered",
  "upload_failed",
];

function asRecords(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v)
    ? v.flatMap((x) => {
        const r = asRecord(x);
        return r ? [r] : [];
      })
    : [];
}

interface Report {
  id: string;
  steps: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
}

/**
 * Index every report (top level + nested children) by submission id, so the
 * join works whether GoWe nests grandchildren inside a child or lists them
 * flat. `seen` visits each raw object once, so a shared or self-referencing
 * `children` array cannot fan out exponentially.
 */
function collectReports(
  raw: unknown,
  byId: Map<string, Report>,
  depth: number,
  seen: Set<object>,
): Report | null {
  const rec = asRecord(raw);
  if (!rec || depth > maxDepth || seen.has(rec)) return null;
  seen.add(rec);
  const report: Report = {
    id: asString(asRecord(rec.submission)?.id) ?? "",
    steps: asRecords(rec.steps),
    tasks: asRecords(rec.tasks),
  };
  if (report.id && !byId.has(report.id)) byId.set(report.id, report);
  for (const child of Array.isArray(rec.children) ? rec.children : []) {
    collectReports(child, byId, depth + 1, seen);
  }
  return report;
}

/**
 * The child reports a step's sub-workflow tasks point at (all of them, not
 * just the first). A child already walked or claimed elsewhere in the tree is
 * not expanded again (`elsewhere`), so its leaves count once; a child that is
 * an ancestor of this step is a cycle and ignored.
 */
function childReportsOf(
  tasks: Record<string, unknown>[],
  byId: ReadonlyMap<string, Report>,
  visited: ReadonlySet<string>,
  ancestors: ReadonlySet<string>,
): { expand: Report[]; elsewhere: boolean } {
  const expand: Report[] = [];
  let elsewhere = false;
  for (const task of tasks) {
    const childId =
      task.kind === "subworkflow" ? asString(task.child_submission_id) : null;
    const child = childId ? byId.get(childId) : undefined;
    if (!child || ancestors.has(child.id)) continue;
    if (visited.has(child.id)) elsewhere = true;
    else if (!expand.includes(child)) expand.push(child);
  }
  return { expand, elsewhere };
}

/**
 * First FAILED task, else the first task, else null. A task without an id is
 * malformed and skipped, so it cannot hide a later task that has one.
 */
export function pickLogTaskId(
  tasks: Record<string, unknown>[],
): string | null {
  const withId = tasks.filter((t) => asString(t.task_id) !== null);
  const failed = withId.find((t) => normalizeStepState(t.state) === "FAILED");
  return asString((failed ?? withId.at(0))?.task_id);
}

function walkReport(
  report: Report,
  depth: number,
  keyPrefix: string,
  byId: ReadonlyMap<string, Report>,
  visited: Set<string>,
  ancestors: ReadonlySet<string>,
  out: VaxpipeStepNode[],
): void {
  if (depth > maxDepth) return;
  const tasksByStep = new Map<string, Record<string, unknown>[]>();
  for (const task of report.tasks) {
    const stepId = asString(task.step_id);
    if (!stepId) continue;
    const existing = tasksByStep.get(stepId);
    if (existing) existing.push(task);
    else tasksByStep.set(stepId, [task]);
  }
  // A repeated step id would repeat its key (a React key downstream); the first wins.
  const seenSteps = new Set<string>();
  for (const step of report.steps) {
    const stepId = asString(step.step_id);
    if (!stepId || seenSteps.has(stepId)) continue;
    seenSteps.add(stepId);
    const tasks = tasksByStep.get(stepId) ?? [];
    const { expand, elsewhere } = childReportsOf(tasks, byId, visited, ancestors);
    const key = `${keyPrefix}${stepId}`;
    const node: VaxpipeStepNode = {
      key,
      stepId,
      depth,
      state: normalizeStepState(step.state),
      rawState: asString(step.state) ?? "",
      wallSeconds: asNumber(step.wall_s),
      taskCount: tasks.length,
      isLeaf: expand.length === 0 && !elsewhere,
      ownerSubmissionId: report.id,
      logTaskId: pickLogTaskId(tasks),
    };
    out.push(node);
    const rowsBeforeChildren = out.length;
    // Claim every child before walking any, so each report is walked at most once.
    for (const child of expand) visited.add(child.id);
    for (const child of expand) {
      walkReport(
        child,
        depth + 1,
        `${key}/${child.id}/`,
        byId,
        visited,
        new Set([...ancestors, child.id]),
        out,
      );
    }
    // A sub-workflow that has no steps yet (just created, or past the depth
    // cap) shows no children, so its proxy step stands for it: left as a
    // non-leaf it would drop out of the count and a running run could read 100%.
    if (expand.length > 0 && !elsewhere && out.length === rowsBeforeChildren) {
      node.isLeaf = true;
    }
  }
}

/** Counts leaf steps only: a sub-workflow's proxy step is represented by its children. */
export function summarizeProgress(
  steps: readonly VaxpipeStepNode[],
): VaxpipeProgress {
  const leaves = steps.filter((s) => s.isLeaf);
  const count = (...states: VaxpipeStepState[]) =>
    leaves.filter((s) => s.state !== null && states.includes(s.state)).length;
  const completed = count("COMPLETED");
  const failed = count("FAILED");
  const skipped = count("SKIPPED");
  const running = count("RUNNING", "DISPATCHED");
  const finished = completed + failed + skipped;
  return {
    total: leaves.length,
    completed,
    failed,
    skipped,
    running,
    finished,
    percent:
      leaves.length === 0 ? null : Math.round((finished / leaves.length) * 100),
    runningStepIds: leaves
      .filter((s) => s.state === "RUNNING" || s.state === "DISPATCHED")
      .map((s) => s.stepId),
  };
}

/** `{code, message, context{step_id, task_id, exit_code, stderr}}`, or a bare message string. */
function runError(raw: unknown): VaxpipeRunError | null {
  const message = asString(raw);
  if (message !== null) {
    return {
      code: null,
      message,
      stepId: null,
      taskId: null,
      exitCode: null,
      stderr: null,
    };
  }
  const rec = asRecord(raw);
  if (!rec) return null;
  const context = asRecord(rec.context);
  const stderr = asString(context?.stderr);
  const error: VaxpipeRunError = {
    code: asString(rec.code),
    message: asString(rec.message),
    stepId: asString(context?.step_id),
    taskId: asString(context?.task_id),
    exitCode: asNumber(context?.exit_code),
    stderr: stderr === null ? null : capLogTail(stderr, maxLogChars).text,
  };
  return Object.values(error).some((value) => value !== null) ? error : null;
}

function outputStateOf(v: unknown): VaxpipeRunSummary["outputState"] {
  return outputStates.find((state) => state === v) ?? null;
}

/**
 * The run page's model, from `GET /submissions/{id}` and
 * `GET /submissions/{id}/timing?include_children=true`. Both inputs are
 * untrusted: malformed parts are skipped, never thrown on.
 */
export function buildRunSnapshot(
  submissionRaw: unknown,
  timingRaw: unknown,
): VaxpipeRunSnapshot {
  const submission = asRecord(submissionRaw) ?? {};
  const timingSubmission = asRecord(asRecord(timingRaw)?.submission);

  const byId = new Map<string, Report>();
  const root = collectReports(timingRaw, byId, 0, new Set());
  const submissionId = asString(submission.id);
  if (root && !root.id && submissionId) root.id = submissionId;
  const steps: VaxpipeStepNode[] = [];
  if (root) {
    const rootIds = new Set([root.id]);
    walkReport(root, 0, "", byId, new Set(rootIds), rootIds, steps);
  }

  const state =
    asString(submission.state) ?? asString(timingSubmission?.state) ?? "UNKNOWN";

  return {
    run: {
      id: submissionId ?? (root?.id || ""),
      state,
      normalizedState: normalizeRunState(state),
      workflowName: asString(submission.workflow_name),
      sample: sampleOf(submission),
      createdAt: asTimestamp(submission.created_at),
      completedAt: asTimestamp(submission.completed_at),
      wallSeconds: asNumber(timingSubmission?.wall_s),
      outputDestination: asString(submission.output_destination),
      outputState: outputStateOf(submission.output_state),
      error: runError(submission.error),
    },
    progress: summarizeProgress(steps),
    steps,
  };
}
