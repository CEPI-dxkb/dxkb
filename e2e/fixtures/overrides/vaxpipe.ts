import {
  goweCancel,
  goweRunIds,
  goweSubmission,
  goweSubmissionRows,
  goweTaskLog,
  goweTiming,
} from "@/lib/e2e-fixtures/gowe-runs";
import {
  sampleOf,
  type VaxpipeCancelResult,
  type VaxpipeRunListItem,
  type VaxpipeRunSnapshot,
  type VaxpipeRunSummary,
  type VaxpipeStepNode,
  type VaxpipeStepState,
  type VaxpipeTaskLog,
} from "@/lib/vaxpipe/gowe-types";
import { buildRunList } from "@/lib/vaxpipe/run-list";
import type { ResultsManifest } from "@/lib/vaxpipe/results/types";
import { wsLocationToPath } from "@/lib/vaxpipe/results/ws-location";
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

/** The running fixture finished and delivered to the workspace. */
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
  let cancelled = false;
  return [
    {
      url: new RegExp(
        `${escapeRegExp(`${submissionsPath}/${id}/cancel`)}(?:\\?|$)`,
      ),
      method: "POST",
      body: (): VaxpipeCancelResult => {
        cancelled = true;
        const outcome = goweCancel(id);
        const counts =
          outcome.kind === "cancelled"
            ? outcome.body
            : { steps_cancelled: 0, tasks_cancelled: 0 };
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

// Results mocks live here too, as `vaxpipeResultsOverrides(id)`: the manifest
// route and the workspace preview reads of the delivered files. A page for a
// run that is COMPLETED and delivered reads both, so a spec that ends in that
// state lists them; the RUNNING fixture of `vaxpipeScenarioOverrides` never
// reads results, so that bundle has none.

/** One tiny, joinable design branch: one substitution, two models. */
const resultCsvs = {
  frequency: "Position,WildType,Mutation,Count\n2,N,K,50\n",
  energySummary:
    "branch,sample,mutation_index,mutation,n,delta_min,delta_median,delta_mean,delta_max,delta_sd,lowest_design,lowest_control,lowest_delta\n" +
    "esm,sample,1,2A_LYS,2,7.5,8.5,8.5,9.5,1.41,-219.5,-226.9,7.4\n",
  energySamples:
    "branch,sample,mutation_index,mutation,struct,design_total_score,control_total_score,delta\n" +
    "esm,sample,1,2A_LYS,1,-219.4,-226.9,7.5\n" +
    "esm,sample,1,2A_LYS,2,-217.4,-226.9,9.5\n",
} as const;

const resultFileNames = {
  frequency: "esm_frequency.csv",
  energySummary: "esm_energy_delta_by_mutation.csv",
  energySamples: "esm_energy_delta_samples.csv",
} as const;

type ResultSlot = keyof typeof resultCsvs;
const resultSlots = Object.keys(resultCsvs) as ResultSlot[];

/** The run's usable results manifest: one ESM branch whose three files sit in its output folder. */
export function vaxpipeResultsManifest(id: string): ResultsManifest {
  const submission = goweSubmission(id);
  if (!submission) throw new Error(`No GoWe fixture run '${id}'`);
  const folderPath = wsLocationToPath(submission.output_destination);
  if (folderPath === null) {
    throw new Error(`GoWe fixture run '${id}' has no output folder`);
  }
  const file = (slot: ResultSlot) => ({
    path: `${folderPath}/${resultFileNames[slot]}`,
    basename: resultFileNames[slot],
    sizeBytes: Buffer.byteLength(resultCsvs[slot]),
  });
  return {
    submissionId: id,
    sample: sampleOf(submission),
    chain: "A",
    variants: ["esm"],
    folderPath,
    branches: [
      {
        branch: "esm",
        frequency: file("frequency"),
        energySummary: file("energySummary"),
        energySamples: file("energySamples"),
      },
    ],
    structure: null,
    problems: [],
    parameters: [],
  };
}

/**
 * `GET /api/vaxpipe/submissions/<id>/results` and the preview read of each of
 * the manifest's files, for a run that is COMPLETED and delivered.
 */
export function vaxpipeResultsOverrides(id: string): JsonOverride[] {
  const manifest = vaxpipeResultsManifest(id);
  return [
    {
      url: new RegExp(
        `${escapeRegExp(`${submissionsPath}/${id}/results`)}(?:\\?|$)`,
      ),
      method: "GET",
      body: manifest,
    },
    ...resultSlots.map(
      (slot): JsonOverride => ({
        url: new RegExp(
          `/api/workspace/preview/.*${escapeRegExp(resultFileNames[slot])}`,
        ),
        method: "GET",
        body: resultCsvs[slot],
        contentType: "text/csv",
      }),
    ),
  ];
}

/**
 * The list and the running fixture, for a page scan (`needsVaxpipe` in
 * `e2e/a11y/routes.ts`) or a spec that only needs the pages to load.
 */
export const vaxpipeScenarioOverrides: JsonOverride[] = [
  vaxpipeRunsListOverride,
  vaxpipeRunReadOverride(goweRunIds.running, [
    vaxpipeRunSnapshot(goweRunIds.running),
  ]),
];
