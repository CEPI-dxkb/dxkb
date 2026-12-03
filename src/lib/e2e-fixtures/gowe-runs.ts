/**
 * Fixture runs for the GoWe workflow server's loopback (`src/app/api/e2e-mock/[...path]/gowe.ts`), as raw GoWe JSON: the app reads them through its own routes, so each shape here is one `buildRunSnapshot` / `buildRunList` / `resultsStage` (`src/lib/vaxpipe/`) must cope with, not a view model. Dependency-free and deterministic: every timestamp is fixed, so a spec that needs "now" (the delivering run turns "slow" after 15 minutes) drives the browser clock instead.
 *
 * A run is keyed by its id:
 * - `sub_e2e0001`: the run the loopback's submit answers with; RUNNING, one step running, the rest waiting (flat).
 * - `sub_e2e_running`: RUNNING; the `esm_branch` step is a sub-workflow (`sub_e2e_running_child`) with one completed and one running leaf.
 * - `sub_e2e_failed`: FAILED; the failed leaf `pmpnn_relax` sits in the sub-workflow `sub_e2e_failed_child`, so its logs resolve only under that id.
 * - `sub_e2e_completed`: COMPLETED and delivered, with realistic `outputs` (`ws:///` locations) for the `esm` and `pmpnn` branches.
 * - `sub_e2e_delivering`: COMPLETED, `output_state` `uploading`, locations still `file://`.
 * - `sub_e2e_upload_failed`: FAILED with `OUTPUT_STAGING_FAILED` after every step completed; `outputs` mixes `ws://` and `file://`.
 * - `sub_e2e_nulloutputs`: COMPLETED and delivered, but `outputs: null` (GoWe's transient state).
 * - `sub_e2e_cancelled`: CANCELLED; the steps after the first became SKIPPED.
 * - `sub_e2e_other_user` and `sub_vaxpipe_lookalike` exist only in the list: another user's Vaxpipe run, and a run whose id (not its workflow) matches the `vaxpipe` search. The app's list drops both.
 */

type GoweRecord = Record<string, unknown>;

export const goweRunIds = {
  submitted: "sub_e2e0001",
  running: "sub_e2e_running",
  failed: "sub_e2e_failed",
  completed: "sub_e2e_completed",
  delivering: "sub_e2e_delivering",
  uploadFailed: "sub_e2e_upload_failed",
  nullOutputs: "sub_e2e_nulloutputs",
  cancelled: "sub_e2e_cancelled",
} as const;

/** The signed-in e2e user, as GoWe records a run's `submitted_by`. */
const goweUser = "e2e-test-user@patricbrc.org";

/** The run's home in the workspace, and where `output_destination` points. */
const workspaceHome = "e2e@bvbrc/home";

/** An unset Go `time.Time`, which GoWe sends for a run that has not finished. */
const goUnsetTime = "0001-01-01T00:00:00Z";

export interface GoweTimingReport {
  submission: { id: string; state: string; wall_s: number };
  steps: { step_id: string; state: string; wall_s?: number; tasks: number }[];
  tasks: {
    task_id: string;
    step_id: string;
    state: string;
    kind: string;
    child_submission_id?: string;
  }[];
  children: GoweTimingReport[];
}

interface TaskPart {
  id: string;
  state: string;
  kind: string;
  childId?: string;
}

interface StepPart {
  stepId: string;
  state: string;
  wallS?: number;
  task?: TaskPart;
}

function task(id: string, state: string, kind = "task"): TaskPart {
  return { id, state, kind };
}

function subworkflow(id: string, state: string, childId: string): TaskPart {
  return { id, state, kind: "subworkflow", childId };
}

function step(
  stepId: string,
  state: string,
  wallS?: number,
  taskPart?: TaskPart,
): StepPart {
  return {
    stepId,
    state,
    ...(wallS === undefined ? {} : { wallS }),
    ...(taskPart ? { task: taskPart } : {}),
  };
}

function report(
  id: string,
  state: string,
  wallS: number,
  parts: StepPart[],
  children: GoweTimingReport[] = [],
): GoweTimingReport {
  return {
    submission: { id, state, wall_s: wallS },
    steps: parts.map((part) => ({
      step_id: part.stepId,
      state: part.state,
      ...(part.wallS === undefined ? {} : { wall_s: part.wallS }),
      tasks: part.task ? 1 : 0,
    })),
    tasks: parts.flatMap((part) =>
      part.task
        ? [
            {
              task_id: part.task.id,
              step_id: part.stepId,
              state: part.task.state,
              kind: part.task.kind,
              ...(part.task.childId
                ? { child_submission_id: part.task.childId }
                : {}),
            },
          ]
        : [],
    ),
    children,
  };
}

/** Every step done (the staging outcome is `output_state`'s to tell): `prepare_structure`, one sub-workflow per branch, `collect_results`. */
function finishedReport(id: string, state: string): GoweTimingReport {
  const key = id.replace(/^sub_/, "");
  const branch = (name: string) =>
    report(`${id}_${name}`, "COMPLETED", 160, [
      step(
        `${name}_sample`,
        "COMPLETED",
        80,
        task(`task_${key}_${name}_sample`, "SUCCESS"),
      ),
      step(
        `${name}_energy`,
        "COMPLETED",
        80,
        task(`task_${key}_${name}_energy`, "SUCCESS"),
      ),
    ]);
  return report(
    id,
    state,
    420,
    [
      step(
        "prepare_structure",
        "COMPLETED",
        40,
        task(`task_${key}_prepare`, "SUCCESS"),
      ),
      step(
        "esm_branch",
        "COMPLETED",
        170,
        subworkflow(`task_${key}_esm`, "SUCCESS", `${id}_esm`),
      ),
      step(
        "pmpnn_branch",
        "COMPLETED",
        170,
        subworkflow(`task_${key}_pmpnn`, "SUCCESS", `${id}_pmpnn`),
      ),
      step(
        "collect_results",
        "COMPLETED",
        20,
        task(`task_${key}_collect`, "SUCCESS"),
      ),
    ],
    [branch("esm"), branch("pmpnn")],
  );
}

/** A CWL `File` as GoWe reports an output. */
function file(location: string, basename: string, size: number): GoweRecord {
  return { class: "File", location, basename, size };
}

/** The outputs the legacy results page reads, one file per branch in `variants` order; `rootFor` picks each branch's location root. */
function outputs(
  sample: string,
  variants: readonly string[],
  rootFor: (variantIndex: number) => string,
): GoweRecord {
  const perBranch = (suffix: string, size: number) =>
    variants.map((variant, index) => {
      const basename = `${sample}_${variant}_${suffix}.csv`;
      return file(`${rootFor(index)}/${basename}`, basename, size);
    });
  return {
    frequency_csvs: perBranch("frequency", 232),
    energy_summary_csvs: perBranch("energy_delta_by_mutation", 1704),
    energy_samples_csvs: perBranch("energy_delta_samples", 19250),
    relaxed_structure: file(
      `${rootFor(0)}/3ft7_relaxed.pdb`,
      "3ft7_relaxed.pdb",
      120411,
    ),
  };
}

const deliveredRoot = (sample: string) =>
  `ws:///${workspaceHome}/Vaxpipe/${sample}`;
const stagedRoot = (id: string) => `file:///scout/gowe-work/${id}`;

const scalarInputs = {
  iterations: 200,
  mutations: 20,
  nstruct: 20,
  relax_seed: 1,
  seed_offset: 0,
  control_seed: 1,
  mutation_list_mode: "per_mutation",
  control_mode: "per_mutation",
};

const structureNames = {
  basename: "3ft7.pdb",
  nameroot: "3ft7",
  nameext: ".pdb",
};

interface RunOptions {
  id: string;
  state: string;
  sample: string;
  variants: readonly string[];
  createdAt: string;
  completedAt?: string;
  outputState: string;
  outputs: GoweRecord | null;
  error?: GoweRecord;
}

/** `GET /submissions/{id}`. `inputs` is rewritten to the staging path once GoWe has prestaged the workspace file; `submitted_inputs` keeps what was sent. */
function submission(options: RunOptions): GoweRecord {
  const { id, sample, variants } = options;
  const common = { sample, chain: "A", variants, ...scalarInputs };
  return {
    id,
    workflow_id: "wf_e2e",
    workflow_name: "vaxpipe",
    state: options.state,
    submitted_by: goweUser,
    created_at: options.createdAt,
    completed_at: options.completedAt ?? goUnsetTime,
    labels: { sample, app: "dxkb" },
    inputs: {
      ...common,
      structure: {
        class: "File",
        location: `file:///tmp/gowe-ws-stage/${id}/3ft7.pdb`,
        ...structureNames,
      },
    },
    submitted_inputs: {
      ...common,
      structure: {
        class: "File",
        location: `ws:///${workspaceHome}/in/3ft7.pdb`,
        ...structureNames,
      },
    },
    // Three slashes: the app builds it with `workspaceUri()` and GoWe echoes it.
    output_destination: `ws:///${workspaceHome}/Vaxpipe/${sample}`,
    output_state: options.outputState,
    outputs: options.outputs,
    ...(options.error ? { error: options.error } : {}),
  };
}

const failedRelaxStderr =
  "ERROR: Cannot open file relaxed/3ft7_relaxed.pdb\nERROR:: Exit from: src/utility/io/ozstream.cc line: 98";

interface RunFixture {
  submission: GoweRecord;
  timing: GoweTimingReport;
}

const bothBranches = ["esm", "pmpnn"] as const;

const runFixtureTable: Record<string, RunFixture> = {
  [goweRunIds.submitted]: {
    submission: submission({
      id: goweRunIds.submitted,
      state: "RUNNING",
      sample: "sample_submitted",
      variants: bothBranches,
      createdAt: "2026-12-02T09:00:00Z",
      outputState: "",
      outputs: null,
    }),
    timing: report(goweRunIds.submitted, "RUNNING", 95, [
      step(
        "prepare_structure",
        "RUNNING",
        95,
        task("task_e2e0001_prepare", "RUNNING"),
      ),
      step("esm_branch", "WAITING"),
      step("pmpnn_branch", "WAITING"),
      step("collect_results", "WAITING"),
    ]),
  },
  [goweRunIds.running]: {
    submission: submission({
      id: goweRunIds.running,
      state: "RUNNING",
      sample: "sample_running",
      variants: ["esm"],
      createdAt: "2026-12-02T08:00:00Z",
      outputState: "",
      outputs: null,
    }),
    timing: report(
      goweRunIds.running,
      "RUNNING",
      412,
      [
        step(
          "prepare_structure",
          "COMPLETED",
          42,
          task("task_e2e_running_prepare", "SUCCESS"),
        ),
        step(
          "esm_branch",
          "RUNNING",
          370,
          subworkflow(
            "task_e2e_running_esm",
            "RUNNING",
            "sub_e2e_running_child",
          ),
        ),
        step("collect_results", "WAITING"),
      ],
      [
        report("sub_e2e_running_child", "RUNNING", 370, [
          step(
            "esm_sample",
            "COMPLETED",
            148,
            task("task_e2e_running_sample", "SUCCESS"),
          ),
          step(
            "esm_energy",
            "RUNNING",
            222,
            task("task_e2e_running_energy", "RUNNING"),
          ),
        ]),
      ],
    ),
  },
  [goweRunIds.failed]: {
    submission: submission({
      id: goweRunIds.failed,
      state: "FAILED",
      sample: "sample_failed",
      variants: ["pmpnn"],
      createdAt: "2026-11-30T09:00:00Z",
      completedAt: "2026-11-30T09:09:00Z",
      outputState: "",
      outputs: null,
      error: {
        code: "TASK_FAILED",
        message: "task task_e2e_failed_relax exited with code 1",
        context: {
          step_id: "pmpnn_relax",
          task_id: "task_e2e_failed_relax",
          exit_code: 1,
          stderr: failedRelaxStderr,
        },
      },
    }),
    timing: report(
      goweRunIds.failed,
      "FAILED",
      530,
      [
        step(
          "prepare_structure",
          "COMPLETED",
          40,
          task("task_e2e_failed_prepare", "SUCCESS"),
        ),
        step(
          "pmpnn_branch",
          "FAILED",
          470,
          subworkflow("task_e2e_failed_pmpnn", "FAILED", "sub_e2e_failed_child"),
        ),
        step("collect_results", "WAITING"),
      ],
      [
        report("sub_e2e_failed_child", "FAILED", 470, [
          step(
            "pmpnn_sample",
            "COMPLETED",
            210,
            task("task_e2e_failed_sample", "SUCCESS"),
          ),
          step(
            "pmpnn_relax",
            "FAILED",
            260,
            task("task_e2e_failed_relax", "FAILED"),
          ),
        ]),
      ],
    ),
  },
  [goweRunIds.completed]: {
    submission: submission({
      id: goweRunIds.completed,
      state: "COMPLETED",
      sample: "sample",
      variants: bothBranches,
      createdAt: "2026-12-01T12:00:00Z",
      completedAt: "2026-12-01T14:30:00Z",
      outputState: "delivered",
      outputs: outputs("sample", bothBranches, () => deliveredRoot("sample")),
    }),
    timing: finishedReport(goweRunIds.completed, "COMPLETED"),
  },
  [goweRunIds.delivering]: {
    submission: submission({
      id: goweRunIds.delivering,
      state: "COMPLETED",
      sample: "sample_delivering",
      variants: bothBranches,
      createdAt: "2026-12-02T07:00:00Z",
      completedAt: "2026-12-02T07:30:00Z",
      outputState: "uploading",
      outputs: outputs("sample_delivering", bothBranches, () =>
        stagedRoot(goweRunIds.delivering),
      ),
    }),
    timing: finishedReport(goweRunIds.delivering, "COMPLETED"),
  },
  [goweRunIds.uploadFailed]: {
    submission: submission({
      id: goweRunIds.uploadFailed,
      state: "FAILED",
      sample: "sample_upload_failed",
      variants: bothBranches,
      createdAt: "2026-11-30T12:00:00Z",
      completedAt: "2026-11-30T14:00:00Z",
      outputState: "upload_failed",
      // The first branch was copied before the upload failed.
      outputs: outputs("sample_upload_failed", bothBranches, (index) =>
        index === 0
          ? deliveredRoot("sample_upload_failed")
          : stagedRoot(goweRunIds.uploadFailed),
      ),
      error: {
        code: "OUTPUT_STAGING_FAILED",
        message: "workspace output upload failed",
      },
    }),
    timing: finishedReport(goweRunIds.uploadFailed, "FAILED"),
  },
  [goweRunIds.nullOutputs]: {
    submission: submission({
      id: goweRunIds.nullOutputs,
      state: "COMPLETED",
      sample: "sample_nulloutputs",
      variants: bothBranches,
      createdAt: "2026-12-01T10:00:00Z",
      completedAt: "2026-12-01T10:40:00Z",
      outputState: "delivered",
      outputs: null,
    }),
    timing: finishedReport(goweRunIds.nullOutputs, "COMPLETED"),
  },
  [goweRunIds.cancelled]: {
    submission: submission({
      id: goweRunIds.cancelled,
      state: "CANCELLED",
      sample: "sample_cancelled",
      variants: bothBranches,
      createdAt: "2026-11-29T09:00:00Z",
      completedAt: "2026-11-29T09:04:00Z",
      outputState: "",
      outputs: null,
    }),
    timing: report(goweRunIds.cancelled, "CANCELLED", 210, [
      step(
        "prepare_structure",
        "COMPLETED",
        40,
        task("task_e2e_cancelled_prepare", "SUCCESS"),
      ),
      step(
        "esm_branch",
        "SKIPPED",
        undefined,
        task("task_e2e_cancelled_esm", "SKIPPED", "cancelled"),
      ),
      step("pmpnn_branch", "SKIPPED"),
      step("collect_results", "SKIPPED"),
    ]),
  },
};

const runFixtures = new Map(Object.entries(runFixtureTable));

/** The list-only runs: they have no timing, logs or cancel (the app never opens them). */
const listOnlyRows: GoweRecord[] = [
  {
    id: "sub_e2e_other_user",
    workflow_id: "wf_e2e",
    workflow_name: "vaxpipe",
    state: "RUNNING",
    submitted_by: "someone-else@patricbrc.org",
    created_at: "2026-12-02T08:30:00Z",
    completed_at: goUnsetTime,
    labels: { sample: "someone_elses_sample", app: "dxkb" },
    output_state: "",
  },
  {
    id: "sub_vaxpipe_lookalike",
    workflow_id: "wf_e2e_demo",
    workflow_name: "cwl-demo",
    state: "COMPLETED",
    submitted_by: goweUser,
    created_at: "2026-12-01T11:00:00Z",
    completed_at: "2026-12-01T11:05:00Z",
    labels: { sample: "demo" },
    output_state: "",
  },
];

const listKeys = [
  "id",
  "workflow_id",
  "workflow_name",
  "state",
  "submitted_by",
  "created_at",
  "completed_at",
  "labels",
  "output_destination",
  "output_state",
] as const;

/** A list row: the submission without its bulky `inputs`, `submitted_inputs` and `outputs`; it keeps `output_destination`, which the app reads for a run's output name. */
function listRow(record: GoweRecord): GoweRecord {
  return Object.fromEntries(listKeys.map((key) => [key, record[key]]));
}

function createdAtMs(row: GoweRecord): number {
  return typeof row.created_at === "string" ? Date.parse(row.created_at) : 0;
}

/** Every list row, newest first (GoWe's default order). */
const listRows: GoweRecord[] = [
  ...[...runFixtures.values()].map((run) => listRow(run.submission)),
  ...listOnlyRows,
].sort((a, b) => createdAtMs(b) - createdAtMs(a));

export function goweSubmissionRows(): GoweRecord[] {
  return listRows;
}

/** `GET /submissions/{id}` for a run in the fixtures; a sub-workflow's own id is not one. */
export function goweSubmission(id: string): GoweRecord | undefined {
  return runFixtures.get(id)?.submission;
}

/** `GET /submissions/{id}/timing`; `children` is empty unless the caller asked for `include_children`. */
export function goweTiming(
  id: string,
  includeChildren: boolean,
): GoweTimingReport | undefined {
  const timing = runFixtures.get(id)?.timing;
  return timing
    ? { ...timing, children: includeChildren ? timing.children : [] }
    : undefined;
}

function flatten(root: GoweTimingReport): GoweTimingReport[] {
  return [root, ...root.children.flatMap(flatten)];
}

const reportsBySubmissionId = new Map<string, GoweTimingReport>(
  [...runFixtures.values()]
    .flatMap((run) => flatten(run.timing))
    .map((entry) => [entry.submission.id, entry]),
);

export interface GoweTaskLog {
  task_id: string;
  step_id: string;
  stdout: string;
  stderr: string;
  exit_code: number | null;
}

const taskOutput = new Map<
  string,
  { stdout: string; stderr?: string; exitCode: number | null }
>(Object.entries({
  task_e2e_running_prepare: {
    stdout: "Cleaning structure 3ft7.pdb\nWrote 3ft7_clean.pdb\n",
    exitCode: 0,
  },
  task_e2e_running_sample: {
    stdout: "Sampled 200 ESM2 mutations\n",
    exitCode: 0,
  },
  task_e2e_running_energy: {
    stdout: "Scoring design 37 of 400\n",
    exitCode: null,
  },
  task_e2e_failed_sample: {
    stdout: "Sampled 200 ProteinMPNN mutations\n",
    exitCode: 0,
  },
  task_e2e_failed_relax: {
    stdout: "protocols.relax: starting FastRelax\n",
    stderr: failedRelaxStderr,
    exitCode: 1,
  },
}));

/**
 * `GET /submissions/{id}/tasks/{taskId}/logs`. A task resolves only under the submission whose report lists it, so a sub-workflow's task asked under its parent's id is `undefined` (a 404), as GoWe answers.
 */
export function goweTaskLog(
  submissionId: string,
  taskId: string,
): GoweTaskLog | undefined {
  const owner = reportsBySubmissionId.get(submissionId);
  const found = owner?.tasks.find((candidate) => candidate.task_id === taskId);
  if (!found) return undefined;
  const output = taskOutput.get(taskId);
  return {
    task_id: found.task_id,
    step_id: found.step_id,
    stdout: output?.stdout ?? "",
    stderr: output?.stderr ?? "",
    // A task without its own entry exited 0 when it succeeded; a task that is
    // still going (or never ran) has no exit code yet.
    exit_code: output
      ? output.exitCode
      : found.state === "SUCCESS"
        ? 0
        : null,
  };
}

const openStepStates = new Set(["WAITING", "READY", "DISPATCHED", "RUNNING"]);
const openTaskStates = new Set([
  "PENDING",
  "SCHEDULED",
  "QUEUED",
  "RUNNING",
  "RETRYING",
]);

export type GoweCancelOutcome =
  | { kind: "cancelled"; body: GoweRecord }
  | { kind: "conflict"; state: string }
  | { kind: "missing" };

/** `PUT /submissions/{id}/cancel`: only a PENDING or RUNNING run can be cancelled. The loopback keeps no state, so a later read still shows the run as it was. */
export function goweCancel(id: string): GoweCancelOutcome {
  const run = runFixtures.get(id);
  if (!run) return { kind: "missing" };
  const state =
    typeof run.submission.state === "string" ? run.submission.state : "";
  if (state !== "PENDING" && state !== "RUNNING") {
    return { kind: "conflict", state };
  }
  const reports = flatten(run.timing);
  return {
    kind: "cancelled",
    body: {
      id,
      workflow_name: "vaxpipe",
      state: "CANCELLED",
      steps_cancelled: reports
        .flatMap((entry) => entry.steps)
        .filter((entry) => openStepStates.has(entry.state)).length,
      tasks_cancelled: reports
        .flatMap((entry) => entry.tasks)
        .filter((entry) => openTaskStates.has(entry.state)).length,
    },
  };
}
