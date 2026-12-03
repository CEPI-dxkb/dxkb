import {
  goweCancel,
  goweRunIds,
  goweSubmission,
  goweSubmissionRows,
  goweTaskLog,
  goweTiming,
} from "@/lib/e2e-fixtures/gowe-runs";
import {
  type VaxpipeCancelResult,
  type VaxpipeRunListItem,
  type VaxpipeRunSnapshot,
  type VaxpipeRunSummary,
  type VaxpipeStepNode,
  type VaxpipeStepState,
  type VaxpipeTaskLog,
} from "@/lib/vaxpipe/gowe-types";
import { buildRunList } from "@/lib/vaxpipe/run-list";
import {
  buildRunSnapshot,
  summarizeProgress,
} from "@/lib/vaxpipe/run-progress";
import type {
  JsonOverride,
  JsonOverrideBodyContext,
} from "../../mocks/backends";
import { e2eUsername } from "./workspace";

// Browser-side mocks for the Vaxpipe run pages. The loopback serves the same
// runs to the server (`src/lib/e2e-fixtures/gowe-runs.ts`), but Playwright's
// `page.route()` cannot see those fetches, and the pages read their data from
// the app's own `/api/vaxpipe/**` routes in the browser. So each body here is
// the production reducer (`buildRunSnapshot`, `buildRunList`) applied to the
// raw GoWe records of a fixture run: the browser model cannot drift from what
// the route would send for it.

export { goweRunIds as vaxpipeRunIds };

const submissionsPath = "/api/vaxpipe/submissions";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The run page's model for a fixture run, as `GET /api/vaxpipe/submissions/<id>` answers it. */
export function vaxpipeRunSnapshot(id: string): VaxpipeRunSnapshot {
  const submission = goweSubmission(id);
  const timing = goweTiming(id, true);
  if (!submission || !timing) throw new Error(`No GoWe fixture run '${id}'`);
  return buildRunSnapshot(submission, timing);
}

function withSteps(
  snapshot: VaxpipeRunSnapshot,
  steps: VaxpipeStepNode[],
  run: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSnapshot {
  return {
    run: { ...snapshot.run, ...run },
    progress: summarizeProgress(steps),
    steps,
  };
}

/** A fixture run's snapshot with some of its run fields replaced (its sample, the delivery state). */
export function vaxpipeRunWith(
  snapshot: VaxpipeRunSnapshot,
  run: Partial<VaxpipeRunSummary>,
): VaxpipeRunSnapshot {
  return withSteps(snapshot, snapshot.steps, run);
}

function stepsAs(
  snapshot: VaxpipeRunSnapshot,
  stateFor: (node: VaxpipeStepNode) => VaxpipeStepState,
): VaxpipeStepNode[] {
  return snapshot.steps.map((node) => {
    const state = stateFor(node);
    return { ...node, state, rawState: state };
  });
}

/**
 * The running fixture a poll later: the sub-workflow's energy step finished
 * and the last step started, so the page's count and chips change while the
 * run is still going.
 */
export function vaxpipeProgressedSnapshot(
  snapshot = vaxpipeRunSnapshot(goweRunIds.running),
): VaxpipeRunSnapshot {
  return withSteps(
    snapshot,
    stepsAs(snapshot, (node) => {
      if (node.stepId === "esm_energy") return "COMPLETED";
      if (node.stepId === "collect_results") return "RUNNING";
      return node.state ?? "WAITING";
    }),
  );
}

/**
 * The running fixture finished and delivered to the workspace (its
 * `outputState` is "delivered"), so the page links the output folder.
 */
export function vaxpipeCompletedSnapshot(
  snapshot = vaxpipeRunSnapshot(goweRunIds.running),
): VaxpipeRunSnapshot {
  return withSteps(
    snapshot,
    stepsAs(snapshot, () => "COMPLETED"),
    {
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      completedAt: "2026-12-02T08:08:00Z",
      wallSeconds: 480,
      outputState: "delivered",
    },
  );
}

/** The running fixture after a cancel: what had not finished is skipped. */
export function vaxpipeCancelledSnapshot(
  snapshot = vaxpipeRunSnapshot(goweRunIds.running),
): VaxpipeRunSnapshot {
  return withSteps(
    snapshot,
    stepsAs(snapshot, (node) =>
      node.state === "COMPLETED" ? "COMPLETED" : "SKIPPED",
    ),
    {
      state: "CANCELLED",
      normalizedState: "CANCELLED",
      completedAt: "2026-12-02T08:07:30Z",
      wallSeconds: 450,
    },
  );
}

/** A failed read as the route answers it: the status and GoWe's own words. */
export interface VaxpipeReadFailure {
  status: number;
  error: string;
}

export type VaxpipeRunAnswer = VaxpipeRunSnapshot | VaxpipeReadFailure;

function isFailure(answer: VaxpipeRunAnswer): answer is VaxpipeReadFailure {
  return "error" in answer;
}

function runReadUrl(id: string): RegExp {
  return new RegExp(`${escapeRegExp(`${submissionsPath}/${id}`)}(?:\\?|$)`);
}

/**
 * `GET /api/vaxpipe/submissions/<id>`: answers in the order given, one per
 * read, then repeats the last, so each poll of the page moves one step along.
 */
export function vaxpipeRunReadOverride(
  id: string,
  answers: readonly VaxpipeRunAnswer[],
): JsonOverride {
  if (answers.length === 0) throw new Error("answers must not be empty");
  const answerFor = ({ callIndex }: JsonOverrideBodyContext) =>
    answers[Math.min(callIndex, answers.length - 1)];
  return {
    url: runReadUrl(id),
    method: "GET",
    status: (context) => {
      const answer = answerFor(context);
      return isFailure(answer) ? answer.status : 200;
    },
    body: (context) => {
      const answer = answerFor(context);
      return isFailure(answer)
        ? { error: answer.error, code: "upstream" }
        : answer;
    },
  };
}

/**
 * The cancel of a run and the read after it. GoWe's cancel does not change
 * what the loopback later says, so the read flips to `after` only once this
 * test's POST has been answered (a call count could flip it on a poll that
 * has nothing to do with the cancel).
 */
export function vaxpipeCancelOverrides(
  id: string,
  before: VaxpipeRunSnapshot,
  after: VaxpipeRunSnapshot,
): JsonOverride[] {
  // Decided here, so a run GoWe would refuse to cancel (not PENDING or
  // RUNNING, or unknown) fails the spec's setup instead of answering a success
  // production never gives. A spec for the 409 path declares its own override.
  const outcome = goweCancel(id);
  if (outcome.kind !== "cancelled") {
    throw new Error(
      `GoWe fixture run '${id}' cannot be cancelled: ${
        outcome.kind === "conflict"
          ? `it is ${outcome.state || "in no known state"} (conflict)`
          : "it is unknown (missing)"
      }`,
    );
  }
  const counts = outcome.body;
  let cancelled = false;
  return [
    {
      url: new RegExp(
        `${escapeRegExp(`${submissionsPath}/${id}/cancel`)}(?:\\?|$)`,
      ),
      method: "POST",
      body: (): VaxpipeCancelResult => {
        cancelled = true;
        return {
          id,
          state: "CANCELLED",
          stepsCancelled: Number(counts.steps_cancelled),
          tasksCancelled: Number(counts.tasks_cancelled),
        };
      },
    },
    {
      url: runReadUrl(id),
      method: "GET",
      body: () => (cancelled ? after : before),
    },
  ];
}

/**
 * `GET /api/vaxpipe/submissions/<submissionId>/tasks/<taskId>/logs`. Only the
 * owning submission's URL is mocked, so a read made under the run's own id
 * (a sub-workflow's task asked of its parent) is an unmocked request, as it
 * is a 404 on GoWe.
 */
export function vaxpipeTaskLogOverride(
  submissionId: string,
  taskId: string,
): JsonOverride {
  const raw = goweTaskLog(submissionId, taskId);
  if (!raw) {
    throw new Error(`No GoWe fixture task '${taskId}' under '${submissionId}'`);
  }
  const log: VaxpipeTaskLog = {
    taskId: raw.task_id,
    stepId: raw.step_id,
    exitCode: raw.exit_code,
    stdout: raw.stdout,
    stderr: raw.stderr,
    stdoutTruncated: false,
    stderrTruncated: false,
  };
  return {
    url: new RegExp(
      `${escapeRegExp(`${submissionsPath}/${submissionId}/tasks/${taskId}/logs`)}(?:\\?|$)`,
    ),
    method: "GET",
    body: log,
  };
}

/** The runs list the app shows the e2e user, newest first. */
export const vaxpipeRunList: VaxpipeRunListItem[] = buildRunList(
  goweSubmissionRows(),
  { userId: e2eUsername },
);

/** `GET /api/vaxpipe/submissions`. */
export const vaxpipeRunsListOverride: JsonOverride = {
  url: new RegExp(`${escapeRegExp(submissionsPath)}(?:\\?|$)`),
  method: "GET",
  body: { runs: vaxpipeRunList, hasMore: false },
};

/**
 * The list, the running fixture and a delivered one, for a page scan
 * (`needsVaxpipe` in `e2e/a11y/routes.ts`) or a spec that only needs the pages
 * to load.
 */
export const vaxpipeScenarioOverrides: JsonOverride[] = [
  vaxpipeRunsListOverride,
  vaxpipeRunReadOverride(goweRunIds.running, [
    vaxpipeRunSnapshot(goweRunIds.running),
  ]),
  vaxpipeRunReadOverride(goweRunIds.completed, [
    vaxpipeRunSnapshot(goweRunIds.completed),
  ]),
];
