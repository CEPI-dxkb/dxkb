import { readFileSync } from "node:fs";
import path from "node:path";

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
import { buildResultsManifest } from "@/lib/vaxpipe/results/manifest";
import type {
  BranchFiles,
  ResultFile,
  ResultsManifest,
  VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";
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
 * The running fixture finished and delivered to the workspace. Its `outputState`
 * is "delivered", so the page goes on to read the run's results (the manifest
 * and the workspace preview of each file): a spec that lets a run reach this
 * snapshot must also install `vaxpipeResultsOverrides` (or
 * `vaxpipe3ft7Overrides`), or those reads are unmocked and fail the test.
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

/** `GET /api/vaxpipe/submissions/<id>/results`: the route's answer for a run. */
export function vaxpipeManifestOverride(
  id: string,
  manifest: ResultsManifest,
): JsonOverride {
  return {
    url: new RegExp(
      `${escapeRegExp(`${submissionsPath}/${id}/results`)}(?:\\?|$)`,
    ),
    method: "GET",
    body: manifest,
  };
}

/**
 * The manifest the route builds for a fixture run as it is: the production
 * reducer applied to the raw GoWe record, so a run with `outputs: null` has
 * the real `problems` text.
 */
export function vaxpipeRawManifest(id: string): ResultsManifest {
  const submission = goweSubmission(id);
  if (!submission) throw new Error(`No GoWe fixture run '${id}'`);
  return buildResultsManifest(submission);
}

/**
 * `GET /api/vaxpipe/submissions/<id>/results` and the preview read of each of
 * the manifest's files, for a run that is COMPLETED and delivered.
 */
export function vaxpipeResultsOverrides(id: string): JsonOverride[] {
  const manifest = vaxpipeResultsManifest(id);
  return [
    vaxpipeManifestOverride(id, manifest),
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

// The 3ft7 results: real outputs of a 45-residue homodimer, three design
// branches of 20 mutations each: the unit fixtures in
// `src/lib/vaxpipe/results/__tests__/fixtures`, read from disk by path (not
// imported, so e2e takes no module from `src`) so that there is one copy.
// Every figure a spec pins comes from these files.

// Resolved from this module, not the working directory. Playwright loads the
// e2e files as CJS, where `__dirname` is the folder of this file.
const resultsFixtureDir = path.resolve(
  __dirname,
  "../../../src/lib/vaxpipe/results/__tests__/fixtures",
);
const fixtureTexts = new Map<string, string>();

/** A fixture file's text, read once. */
function fixtureText(name: string): string {
  let text = fixtureTexts.get(name);
  if (text === undefined) {
    text = readFileSync(path.join(resultsFixtureDir, name), "utf8");
    fixtureTexts.set(name, text);
  }
  return text;
}

/** The sample of the 3ft7 runs: the title of the run page and the consensus banner's sample. */
export const vaxpipe3ft7Sample = "3ft7";

/** The branches the 3ft7 run delivered, in the order the backend lists them. */
export const vaxpipe3ft7Branches: readonly VaxpipeBranch[] = [
  "esm",
  "pmpnn",
  "indes",
];

/** The file the manifest names as the pipeline's relaxed structure; its bytes are `3ft7.pdb`. */
const relaxedStructureName = "3ft7_relaxed.pdb";

type BranchField = Exclude<keyof BranchFiles, "branch">;

const branchFileSuffix: Record<BranchField, string> = {
  frequency: "frequency",
  energySummary: "energy_delta_by_mutation",
  energySamples: "energy_delta_samples",
};

const branchFields = Object.keys(branchFileSuffix) as BranchField[];

/** The delivered file name of a branch's file, which is also its fixture's. */
export function vaxpipe3ft7FileName(
  branch: VaxpipeBranch,
  field: BranchField,
): string {
  return `3ft7_${branch}_${branchFileSuffix[field]}.csv`;
}

/** A fixture file's text. */
function branchFileText(
  branch: VaxpipeBranch,
  field: BranchField,
): string {
  return fixtureText(vaxpipe3ft7FileName(branch, field));
}

/** A read of a file that fails `times` times, with `status` and GoWe's own `error`, before it succeeds. */
export interface Vaxpipe3ft7ReadFailure {
  times: number;
  status: number;
  error: string;
}

export interface Vaxpipe3ft7Options {
  /** The branches the run delivered, in manifest order; all three by default. */
  branches?: readonly VaxpipeBranch[];
  /** The manifest's sample; `vaxpipe3ft7Sample` by default. */
  sample?: string;
  /**
   * Lists `3ft7_relaxed.pdb` (the 3ft7 structure) as the pipeline's relaxed
   * structure and serves it, which brings up the structure panel's Mol*
   * viewer; off by default, so a spec that does not look at 3D never loads it.
   */
  structure?: boolean;
  /** Preview reads that fail before they succeed, by file name. */
  failures?: Record<string, Vaxpipe3ft7ReadFailure>;
}

/**
 * A fixture run as a COMPLETED, delivered run of the 3ft7 structure: its
 * snapshot with the 3ft7 sample, so the page's title, the consensus banner and
 * the files agree.
 */
export function vaxpipe3ft7RunSnapshot(
  id: string = goweRunIds.completed,
  run: Partial<VaxpipeRunSummary> = {},
): VaxpipeRunSnapshot {
  return vaxpipeRunWith(vaxpipeRunSnapshot(id), {
    sample: vaxpipe3ft7Sample,
    ...run,
  });
}

/**
 * The usable manifest of a 3ft7 run: the production reducer's own facts for
 * the fixture run (chain, output folder, parameters) with the three 3ft7 files
 * of each delivered branch. Each file's `sizeBytes` is its served byte length:
 * the results hook rejects a read that comes back at another size.
 */
export function vaxpipe3ft7Manifest(
  id: string,
  options: Vaxpipe3ft7Options = {},
): ResultsManifest {
  const {
    branches = vaxpipe3ft7Branches,
    sample = vaxpipe3ft7Sample,
    structure = false,
  } = options;
  const base = vaxpipeRawManifest(id);
  const { folderPath } = base;
  if (folderPath === null) {
    throw new Error(`GoWe fixture run '${id}' has no output folder`);
  }
  const file = (name: string): ResultFile => ({
    path: `${folderPath}/${name}`,
    basename: name,
    sizeBytes: Buffer.byteLength(fixtureText(name)),
  });
  return {
    ...base,
    sample,
    variants: [...branches],
    branches: branches.map(
      (branch): BranchFiles => ({
        branch,
        frequency: file(vaxpipe3ft7FileName(branch, "frequency")),
        energySummary: file(vaxpipe3ft7FileName(branch, "energySummary")),
        energySamples: file(vaxpipe3ft7FileName(branch, "energySamples")),
      }),
    ),
    structure: structure
      ? { path: `${folderPath}/${relaxedStructureName}`, source: "output" }
      : null,
    problems: [],
  };
}

interface ServedFile {
  name: string;
  text: string;
  contentType: string;
}

/**
 * The preview read (what the results hook parses) and the view read (the
 * download link, the Mol* viewer) of a delivered file, answered with its text.
 * The preview read fails first when `failure` says so, as the route does:
 * `{ error, code }` with the failure's status.
 */
function workspaceFileOverrides(
  file: ServedFile,
  failure: Vaxpipe3ft7ReadFailure | undefined,
): JsonOverride[] {
  const pattern = (route: "preview" | "view") =>
    new RegExp(
      `/api/workspace/${route}/.*${escapeRegExp(file.name)}(?:\\?|$)`,
    );
  const failing = ({ callIndex }: JsonOverrideBodyContext) =>
    failure !== undefined && callIndex < failure.times;
  return [
    {
      url: pattern("preview"),
      method: "GET",
      status: (context) =>
        failure !== undefined && failing(context) ? failure.status : 200,
      body: (context) =>
        failure !== undefined && failing(context)
          ? { error: failure.error, code: "upstream" }
          : file.text,
      contentType: file.contentType,
    },
    {
      url: pattern("view"),
      method: "GET",
      body: file.text,
      contentType: file.contentType,
      // As the view route answers: shown inline, so a link must say `download`.
      headers: {
        "Content-Disposition": `inline; filename="${file.name}"`,
        "X-Content-Type-Options": "nosniff",
      },
    },
  ];
}

/**
 * `GET /api/vaxpipe/submissions/<id>/results` for a 3ft7 run and the workspace
 * reads of every file it lists. Put it before `workspaceOverrides`: that
 * bundle answers every preview and view read with JSON, and the first match
 * wins.
 */
export function vaxpipe3ft7Overrides(
  id: string,
  options: Vaxpipe3ft7Options = {},
): JsonOverride[] {
  const { branches = vaxpipe3ft7Branches, failures = {} } = options;
  const files: ServedFile[] = [
    ...branches.flatMap((branch) =>
      branchFields.map((field) => ({
        name: vaxpipe3ft7FileName(branch, field),
        text: branchFileText(branch, field),
        contentType: "text/csv",
      })),
    ),
    ...(options.structure
      ? [
          {
            name: relaxedStructureName,
            text: fixtureText("3ft7.pdb"),
            contentType: "text/plain",
          },
        ]
      : []),
  ];
  return [
    vaxpipeManifestOverride(id, vaxpipe3ft7Manifest(id, options)),
    ...files.flatMap((file) =>
      workspaceFileOverrides(file, failures[file.name]),
    ),
  ];
}

/**
 * The list, the running fixture and a delivered 3ft7 run with its results, for
 * a page scan (`needsVaxpipe` in `e2e/a11y/routes.ts`) or a spec that only
 * needs the pages to load.
 */
export const vaxpipeScenarioOverrides: JsonOverride[] = [
  vaxpipeRunsListOverride,
  vaxpipeRunReadOverride(goweRunIds.running, [
    vaxpipeRunSnapshot(goweRunIds.running),
  ]),
  vaxpipeRunReadOverride(goweRunIds.completed, [vaxpipe3ft7RunSnapshot()]),
  ...vaxpipe3ft7Overrides(goweRunIds.completed),
];
