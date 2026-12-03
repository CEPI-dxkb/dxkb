import {
  asNumber,
  asRecord,
  asString,
  isActiveRunState,
  isTerminalRunState,
  normalizeRunState,
  normalizeStepState,
} from "../gowe-types";
import {
  buildRunSnapshot,
  pickLogTaskId,
  summarizeProgress,
} from "../run-progress";

function step(stepId: string, state: string, wallS?: number) {
  return { step_id: stepId, state, ...(wallS === undefined ? {} : { wall_s: wallS }) };
}

function task(
  taskId: string,
  stepId: string,
  state = "COMPLETED",
  extra: Record<string, unknown> = {},
) {
  return { task_id: taskId, step_id: stepId, state, ...extra };
}

function proxy(taskId: string, stepId: string, childId: string, state = "RUNNING") {
  return task(taskId, stepId, state, {
    kind: "subworkflow",
    child_submission_id: childId,
  });
}

function report(
  id: string,
  steps: unknown[],
  tasks: unknown[] = [],
  children: unknown[] = [],
) {
  return { submission: { id, state: "RUNNING" }, steps, tasks, children };
}

const submission = { id: "sub_root", state: "RUNNING" };

describe("gowe-types helpers", () => {
  it("accepts only plain objects as records", () => {
    expect(asRecord({ a: 1 })).toEqual({ a: 1 });
    expect(asRecord(null)).toBeNull();
    expect(asRecord([1])).toBeNull();
    expect(asRecord("x")).toBeNull();
  });

  it("accepts only non-empty strings and finite numbers", () => {
    expect(asString("a")).toBe("a");
    expect(asString("")).toBeNull();
    expect(asString(3)).toBeNull();
    expect(asNumber(2.5)).toBe(2.5);
    expect(asNumber(Number.NaN)).toBeNull();
    expect(asNumber(Number.POSITIVE_INFINITY)).toBeNull();
    expect(asNumber("3")).toBeNull();
  });

  it("normalises run and step states case-insensitively", () => {
    expect(normalizeRunState("running")).toBe("RUNNING");
    expect(normalizeRunState("Running")).toBe("RUNNING");
    expect(normalizeRunState("ABORTED")).toBeNull();
    expect(normalizeRunState(7)).toBeNull();
    expect(normalizeStepState("dispatched")).toBe("DISPATCHED");
    expect(normalizeStepState("PAUSED")).toBeNull();
  });

  it("treats only COMPLETED, FAILED and CANCELLED as terminal", () => {
    expect(isTerminalRunState("completed")).toBe(true);
    expect(isTerminalRunState("FAILED")).toBe(true);
    expect(isTerminalRunState("Cancelled")).toBe(true);
    expect(isTerminalRunState("RUNNING")).toBe(false);
    expect(isTerminalRunState("ABORTED")).toBe(false);
    expect(isTerminalRunState("UNKNOWN")).toBe(false);
    expect(isTerminalRunState(undefined)).toBe(false);
  });

  it("treats only PENDING and RUNNING as active, in any case", () => {
    expect(isActiveRunState("PENDING")).toBe(true);
    expect(isActiveRunState("running")).toBe(true);
    expect(isActiveRunState("Running")).toBe(true);
    expect(isActiveRunState("COMPLETED")).toBe(false);
    expect(isActiveRunState("CANCELLED")).toBe(false);
    expect(isActiveRunState("ABORTED")).toBe(false);
    expect(isActiveRunState(undefined)).toBe(false);
  });
});

describe("buildRunSnapshot", () => {
  it("counts a flat run (case 1)", () => {
    const timing = report("sub_root", [
      step("a", "COMPLETED", 12),
      step("b", "RUNNING"),
      step("c", "WAITING"),
      step("d", "FAILED"),
    ]);

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(progress).toEqual({
      total: 4,
      completed: 1,
      failed: 1,
      skipped: 0,
      running: 1,
      finished: 2,
      percent: 50,
      runningStepIds: ["b"],
    });
    expect(steps.map((node) => node.key)).toEqual(["a", "b", "c", "d"]);
    expect(steps[0]).toEqual({
      key: "a",
      stepId: "a",
      depth: 0,
      state: "COMPLETED",
      rawState: "COMPLETED",
      wallSeconds: 12,
      taskCount: 0,
      isLeaf: true,
      ownerSubmissionId: "sub_root",
      logTaskId: null,
    });
  });

  it("expands a sub-workflow child under its proxy step (case 2)", () => {
    const timing = report(
      "sub_root",
      [step("prepare", "COMPLETED"), step("consensus", "RUNNING")],
      [task("t_prep", "prepare"), proxy("t_proxy", "consensus", "sub_c1")],
      [
        report(
          "sub_c1",
          [step("esm", "COMPLETED"), step("pmpnn", "RUNNING")],
          [task("t_esm", "esm"), task("t_pmpnn", "pmpnn", "RUNNING")],
        ),
      ],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => [node.key, node.depth, node.isLeaf])).toEqual([
      ["prepare", 0, true],
      ["consensus", 0, false],
      ["consensus/sub_c1/esm", 1, true],
      ["consensus/sub_c1/pmpnn", 1, true],
    ]);
    const esm = steps.find((node) => node.key === "consensus/sub_c1/esm");
    expect(esm).toEqual(
      expect.objectContaining({
        ownerSubmissionId: "sub_c1",
        logTaskId: "t_esm",
        taskCount: 1,
      }),
    );
    expect(steps[1]).toEqual(
      expect.objectContaining({ ownerSubmissionId: "sub_root", taskCount: 1 }),
    );
    expect(progress).toEqual(
      expect.objectContaining({
        total: 3,
        completed: 2,
        running: 1,
        finished: 2,
        percent: 67,
        runningStepIds: ["pmpnn"],
      }),
    );
  });

  it("keeps a proxy step whose child has no steps yet as one running leaf", () => {
    const timing = report(
      "sub_root",
      [step("prepare", "COMPLETED"), step("consensus", "RUNNING")],
      [task("t_prep", "prepare"), proxy("t_proxy", "consensus", "sub_c1")],
      [report("sub_c1", [])],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => [node.key, node.isLeaf])).toEqual([
      ["prepare", true],
      ["consensus", true],
    ]);
    expect(progress).toEqual(
      expect.objectContaining({
        total: 2,
        completed: 1,
        running: 1,
        percent: 50,
        runningStepIds: ["consensus"],
      }),
    );
  });

  it("expands every child of a step with two proxy tasks (case 3)", () => {
    const timing = report(
      "sub_root",
      [step("branches", "RUNNING")],
      [
        proxy("t_p1", "branches", "sub_esm"),
        proxy("t_p2", "branches", "sub_pmpnn"),
      ],
      [
        report("sub_esm", [step("sample", "COMPLETED")]),
        report("sub_pmpnn", [step("sample", "RUNNING")]),
      ],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => node.key)).toEqual([
      "branches",
      "branches/sub_esm/sample",
      "branches/sub_pmpnn/sample",
    ]);
    expect(steps[0]?.isLeaf).toBe(false);
    expect(steps[0]?.taskCount).toBe(2);
    expect(progress.total).toBe(2);
    expect(progress.completed).toBe(1);
    expect(progress.running).toBe(1);
  });

  it("terminates on a child that lists itself and on proxy cycles (case 4)", () => {
    const child: Record<string, unknown> = report(
      "sub_c1",
      [step("loop", "RUNNING"), step("back", "RUNNING")],
      [proxy("t_self", "loop", "sub_c1"), proxy("t_root", "back", "sub_root")],
    );
    child.children = [child, child];
    const timing = report(
      "sub_root",
      [step("outer", "RUNNING")],
      [proxy("t_outer", "outer", "sub_c1")],
      [child],
    );

    const { steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => node.key)).toEqual([
      "outer",
      "outer/sub_c1/loop",
      "outer/sub_c1/back",
    ]);
    expect(new Set(steps.map((node) => node.key)).size).toBe(steps.length);
    expect(steps[1]?.isLeaf).toBe(true);
    expect(steps[2]?.isLeaf).toBe(true);
  });

  it("joins grandchildren listed flat or nested (case 5)", () => {
    const grandchildFlat = report("sub_g1", [step("leaf_flat", "COMPLETED")]);
    const grandchildNested = report("sub_g2", [step("leaf_nested", "RUNNING")]);
    const child = report(
      "sub_c1",
      [step("left", "RUNNING"), step("right", "RUNNING")],
      [proxy("t_l", "left", "sub_g1"), proxy("t_r", "right", "sub_g2")],
      [grandchildNested],
    );
    const timing = report(
      "sub_root",
      [step("consensus", "RUNNING")],
      [proxy("t_c", "consensus", "sub_c1")],
      [child, grandchildFlat],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => [node.key, node.depth])).toEqual([
      ["consensus", 0],
      ["consensus/sub_c1/left", 1],
      ["consensus/sub_c1/left/sub_g1/leaf_flat", 2],
      ["consensus/sub_c1/right", 1],
      ["consensus/sub_c1/right/sub_g2/leaf_nested", 2],
    ]);
    expect(steps[2]?.ownerSubmissionId).toBe("sub_g1");
    expect(steps[4]?.ownerSubmissionId).toBe("sub_g2");
    expect(progress.total).toBe(2);
  });

  it("keeps a proxy step whose child is absent as one leaf (case 6)", () => {
    const timing = report(
      "sub_root",
      [step("consensus", "RUNNING"), step("report", "WAITING")],
      [proxy("t_proxy", "consensus", "sub_missing")],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps[0]).toEqual(
      expect.objectContaining({ isLeaf: true, logTaskId: "t_proxy" }),
    );
    expect(progress).toEqual(
      expect.objectContaining({ total: 2, running: 1, runningStepIds: ["consensus"] }),
    );
  });

  it("ignores child_submission_id on a task that is not a sub-workflow", () => {
    const timing = report(
      "sub_root",
      [step("a", "RUNNING")],
      [task("t_a", "a", "RUNNING", { child_submission_id: "sub_c1" })],
      [report("sub_c1", [step("hidden", "RUNNING")])],
    );

    expect(buildRunSnapshot(submission, timing).steps.map((n) => n.key)).toEqual([
      "a",
    ]);
  });

  it("stops at the depth cap", () => {
    let nested: Record<string, unknown> = report("sub_d20", [step("s20", "RUNNING")]);
    for (let level = 19; level >= 1; level -= 1) {
      nested = report(
        `sub_d${String(level)}`,
        [step(`s${String(level)}`, "RUNNING")],
        [proxy(`t${String(level)}`, `s${String(level)}`, `sub_d${String(level + 1)}`)],
        [nested],
      );
    }
    const timing = report(
      "sub_root",
      [step("s0", "RUNNING")],
      [proxy("t0", "s0", "sub_d1")],
      [nested],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(Math.max(...steps.map((node) => node.depth))).toBe(16);
    expect(steps).toHaveLength(17);
    expect(steps.at(-1)?.isLeaf).toBe(true);
    expect(progress.total).toBe(1);
    expect(progress.runningStepIds).toEqual(["s16"]);
  });

  it("does not blow up on a shared children array referenced many times", () => {
    const shared: unknown[] = [];
    const wide = Array.from({ length: 8 }, (_, index) => ({
      submission: { id: `sub_w${String(index)}` },
      steps: [],
      tasks: [],
      children: shared,
    }));
    shared.push(...wide);
    const timing = report("sub_root", [step("a", "RUNNING")], [], shared);

    const { steps } = buildRunSnapshot(submission, timing);

    expect(steps).toHaveLength(1);
  });

  it("walks a child reachable through two paths once", () => {
    const timing = report(
      "sub_root",
      [step("x", "RUNNING")],
      [proxy("t_x1", "x", "sub_c1"), proxy("t_x2", "x", "sub_c2")],
      [
        report("sub_c1", [step("s1", "RUNNING")], [proxy("t_s1", "s1", "sub_c2")]),
        report("sub_c2", [step("leaf", "RUNNING")], [task("t_leaf", "leaf", "RUNNING")]),
      ],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => [node.key, node.isLeaf])).toEqual([
      ["x", false],
      ["x/sub_c1/s1", false],
      ["x/sub_c2/leaf", true],
    ]);
    expect(progress).toEqual(
      expect.objectContaining({ total: 1, running: 1, runningStepIds: ["leaf"] }),
    );
  });

  it("keeps a step whose child is already shown elsewhere off the leaf count", () => {
    const timing = report(
      "sub_root",
      [step("a", "RUNNING"), step("b", "RUNNING")],
      [proxy("t_a", "a", "sub_c1"), proxy("t_b", "b", "sub_c1")],
      [report("sub_c1", [step("leaf", "COMPLETED")])],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);

    expect(steps.map((node) => [node.key, node.isLeaf])).toEqual([
      ["a", false],
      ["a/sub_c1/leaf", true],
      ["b", false],
    ]);
    expect(progress).toEqual(expect.objectContaining({ total: 1, completed: 1 }));
  });

  it("lists a repeated step id once so every key stays unique", () => {
    const timing = report(
      "sub_root",
      [step("a", "COMPLETED"), step("a", "RUNNING"), step("b", "WAITING")],
      [proxy("t_a", "a", "sub_c1")],
      [report("sub_c1", [step("leaf", "COMPLETED"), step("leaf", "FAILED")])],
    );

    const { progress, steps } = buildRunSnapshot(submission, timing);
    const keys = steps.map((node) => node.key);

    expect(keys).toEqual(["a", "a/sub_c1/leaf", "b"]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(steps[0]?.state).toBe("COMPLETED");
    expect(progress.total).toBe(2);
  });

  it("does not throw on a task state whose toString is hostile", () => {
    const timing: unknown = JSON.parse(
      JSON.stringify(
        report(
          "sub_root",
          [step("a", "RUNNING")],
          [
            { task_id: "t_first", step_id: "a", state: { toString: 1 } },
            { task_id: "t_second", step_id: "a", state: { valueOf: 1 } },
          ],
        ),
      ),
    );

    const { steps } = buildRunSnapshot(submission, timing);

    expect(steps[0]).toEqual(
      expect.objectContaining({ key: "a", logTaskId: "t_first", taskCount: 2 }),
    );
  });

  it("owns root nodes by the submission id when the timing root has none", () => {
    const timing = { steps: [step("a", "RUNNING")], tasks: [] };

    const { run, steps } = buildRunSnapshot(submission, timing);

    expect(run.id).toBe("sub_root");
    expect(steps[0]?.ownerSubmissionId).toBe("sub_root");
  });

  it("counts a cancelled run's skipped steps as finished but not completed (case 7)", () => {
    const timing = report("sub_root", [
      step("a", "SKIPPED"),
      step("b", "SKIPPED"),
      step("c", "SKIPPED"),
    ]);

    const { run, progress } = buildRunSnapshot(
      { id: "sub_root", state: "CANCELLED" },
      timing,
    );

    expect(run.normalizedState).toBe("CANCELLED");
    expect(progress).toEqual(
      expect.objectContaining({
        total: 3,
        skipped: 3,
        completed: 0,
        finished: 3,
        percent: 100,
      }),
    );
  });

  it("picks the log task of each node (case 8)", () => {
    const timing = report(
      "sub_root",
      [step("multi", "FAILED"), step("single", "COMPLETED"), step("none", "WAITING"), step("branch", "FAILED")],
      [
        task("t_ok", "multi"),
        task("t_bad", "multi", "failed"),
        task("t_single", "single"),
        proxy("t_proxy", "branch", "sub_c1", "FAILED"),
      ],
      [
        report(
          "sub_c1",
          [step("esm", "FAILED")],
          [task("t_esm_ok", "esm"), task("t_esm_bad", "esm", "FAILED")],
        ),
      ],
    );

    const { steps } = buildRunSnapshot(submission, timing);
    const byKey = new Map(steps.map((node) => [node.key, node]));

    expect(byKey.get("multi")?.logTaskId).toBe("t_bad");
    expect(byKey.get("single")?.logTaskId).toBe("t_single");
    expect(byKey.get("none")?.logTaskId).toBeNull();
    expect(byKey.get("branch/sub_c1/esm")).toEqual(
      expect.objectContaining({
        ownerSubmissionId: "sub_c1",
        logTaskId: "t_esm_bad",
      }),
    );
  });

  it.each([
    ["null", null],
    ["an empty object", {}],
    ["a string steps field", { steps: "x" }],
    ["a string", "garbage"],
    ["an array", [1, 2]],
  ])("survives timing that is %s (case 9)", (_label, timing) => {
    const snapshot = buildRunSnapshot(submission, timing);

    expect(snapshot.steps).toEqual([]);
    expect(snapshot.progress.percent).toBeNull();
    expect(snapshot.progress.total).toBe(0);
    expect(snapshot.run.id).toBe("sub_root");
  });

  it("skips hostile entries inside steps, tasks and children", () => {
    const timing = {
      submission: { id: 42, state: ["RUNNING"], wall_s: "10" },
      steps: [
        null,
        "step",
        { step_id: 7, state: "RUNNING" },
        { step_id: "", state: "RUNNING" },
        { step_id: "ok", state: 5, wall_s: Number.NaN },
        { step_id: "__proto__", state: "COMPLETED" },
      ],
      tasks: [null, { step_id: "ok", task_id: 9, kind: "subworkflow", child_submission_id: {} }],
      children: "nope",
    };

    const { run, steps, progress } = buildRunSnapshot(null, timing);

    expect(steps.map((node) => node.key)).toEqual(["ok", "__proto__"]);
    expect(steps[0]).toEqual(
      expect.objectContaining({
        state: null,
        rawState: "",
        wallSeconds: null,
        taskCount: 1,
        isLeaf: true,
        logTaskId: null,
        ownerSubmissionId: "",
      }),
    );
    expect(progress.total).toBe(2);
    expect(progress.completed).toBe(1);
    expect(run).toEqual(
      expect.objectContaining({
        id: "",
        state: "UNKNOWN",
        normalizedState: null,
        wallSeconds: null,
      }),
    );
  });

  it("keeps an unknown step state as raw text and leaves it uncounted", () => {
    const timing = report("sub_root", [step("a", "PAUSED"), step("b", "completed")]);

    const { steps, progress } = buildRunSnapshot(submission, timing);

    expect(steps[0]).toEqual(expect.objectContaining({ state: null, rawState: "PAUSED" }));
    expect(steps[1]?.state).toBe("COMPLETED");
    expect(progress).toEqual(
      expect.objectContaining({ total: 2, completed: 1, finished: 1, percent: 50 }),
    );
  });

  it("normalises the run state and keeps unknown states non-terminal (case 10)", () => {
    expect(buildRunSnapshot({ state: "running" }, null).run.normalizedState).toBe("RUNNING");
    expect(buildRunSnapshot({ state: "Running" }, null).run.normalizedState).toBe("RUNNING");

    const aborted = buildRunSnapshot({ state: "ABORTED" }, null).run;
    expect(aborted.state).toBe("ABORTED");
    expect(aborted.normalizedState).toBeNull();
    expect(isTerminalRunState(aborted.state)).toBe(false);
  });

  it("falls back to the timing state, then UNKNOWN", () => {
    const timing = { submission: { id: "sub_t", state: "COMPLETED", wall_s: 321 } };

    expect(buildRunSnapshot({}, timing).run).toEqual(
      expect.objectContaining({
        id: "sub_t",
        state: "COMPLETED",
        normalizedState: "COMPLETED",
        wallSeconds: 321,
      }),
    );
    expect(buildRunSnapshot({}, {}).run.state).toBe("UNKNOWN");
  });

  it("reads the summary fields, sample precedence and output state (case 11)", () => {
    const full = buildRunSnapshot(
      {
        id: "sub_root",
        state: "COMPLETED",
        workflow_name: "vaxpipe-v2",
        created_at: "2026-12-01T10:00:00Z",
        completed_at: "2026-12-01T11:00:00Z",
        labels: { sample: "from-labels" },
        inputs: { sample: "from-inputs" },
        output_destination: "ws:///user@bvbrc/home/Vaxpipe/run-1",
        output_state: "delivered",
      },
      null,
    ).run;

    expect(full).toEqual({
      id: "sub_root",
      state: "COMPLETED",
      normalizedState: "COMPLETED",
      workflowName: "vaxpipe-v2",
      sample: "from-labels",
      createdAt: "2026-12-01T10:00:00Z",
      completedAt: "2026-12-01T11:00:00Z",
      wallSeconds: null,
      outputDestination: "ws:///user@bvbrc/home/Vaxpipe/run-1",
      outputState: "delivered",
      error: null,
    });

    const fromInputs = buildRunSnapshot(
      { labels: { sample: "" }, inputs: { sample: "from-inputs" }, output_state: "" },
      null,
    ).run;
    expect(fromInputs.sample).toBe("from-inputs");
    expect(fromInputs.outputState).toBeNull();

    const bare = buildRunSnapshot({ labels: "x", output_state: "copying" }, null).run;
    expect(bare.sample).toBeNull();
    expect(bare.outputState).toBeNull();

    expect(buildRunSnapshot({ output_state: "uploading" }, null).run.outputState).toBe("uploading");
    expect(buildRunSnapshot({ output_state: "upload_failed" }, null).run.outputState).toBe(
      "upload_failed",
    );
  });

  it("drops Go zero-value and unparsable timestamps", () => {
    const run = buildRunSnapshot(
      { created_at: "0001-01-01T00:00:00Z", completed_at: "not a date" },
      null,
    ).run;

    expect(run.createdAt).toBeNull();
    expect(run.completedAt).toBeNull();
  });

  it("extracts the run error code, message and context", () => {
    const run = buildRunSnapshot(
      {
        state: "FAILED",
        error: {
          code: "TASK_FAILED",
          message: "step esm failed",
          context: {
            step_id: "esm",
            task_id: "t_esm",
            exit_code: 137,
            stderr: "Killed",
          },
        },
      },
      null,
    ).run;

    expect(run.error).toEqual({
      code: "TASK_FAILED",
      message: "step esm failed",
      stepId: "esm",
      taskId: "t_esm",
      exitCode: 137,
      stderr: "Killed",
    });

    expect(
      buildRunSnapshot(
        { error: { code: "OUTPUT_STAGING_FAILED", message: "workspace output upload failed" } },
        null,
      ).run.error,
    ).toEqual({
      code: "OUTPUT_STAGING_FAILED",
      message: "workspace output upload failed",
      stepId: null,
      taskId: null,
      exitCode: null,
      stderr: null,
    });
  });

  it("keeps only the tail of an oversized error stderr, so a snapshot stays small", () => {
    const stderr = `${"head-".repeat(100_000)}the failure is here`;
    expect(stderr.length).toBeGreaterThan(200_000);

    const error = buildRunSnapshot(
      {
        state: "FAILED",
        error: { code: "TASK_FAILED", context: { step_id: "esm", stderr } },
      },
      null,
    ).run.error;

    expect(error?.stderr).toHaveLength(200_000);
    expect(error?.stderr?.endsWith("the failure is here")).toBe(true);
    expect(error?.stderr).toBe(stderr.slice(-200_000));
  });

  it("leaves an error stderr that fits exactly as it was", () => {
    const stderr = "x".repeat(200_000);
    expect(
      buildRunSnapshot(
        { state: "FAILED", error: { context: { stderr } } },
        null,
      ).run.error?.stderr,
    ).toBe(stderr);
  });

  it("reads a bare error string as the message and ignores an empty error", () => {
    expect(buildRunSnapshot({ error: "boom" }, null).run.error).toEqual({
      code: null,
      message: "boom",
      stepId: null,
      taskId: null,
      exitCode: null,
      stderr: null,
    });
    expect(buildRunSnapshot({ error: {} }, null).run.error).toBeNull();
    expect(buildRunSnapshot({ error: null }, null).run.error).toBeNull();
    expect(buildRunSnapshot({ error: { context: "x" } }, null).run.error).toBeNull();
  });
});

describe("summarizeProgress", () => {
  it("counts only leaves and treats DISPATCHED as running", () => {
    const node = (stepId: string, state: string | null, isLeaf = true) => ({
      key: stepId,
      stepId,
      depth: 0,
      state: normalizeStepState(state),
      rawState: state ?? "",
      wallSeconds: null,
      taskCount: 0,
      isLeaf,
      ownerSubmissionId: "sub_root",
      logTaskId: null,
    });

    expect(
      summarizeProgress([
        node("parent", "RUNNING", false),
        node("a", "DISPATCHED"),
        node("b", "READY"),
        node("c", null),
      ]),
    ).toEqual({
      total: 3,
      completed: 0,
      failed: 0,
      skipped: 0,
      running: 1,
      finished: 0,
      percent: 0,
      runningStepIds: ["a"],
    });
    expect(summarizeProgress([]).percent).toBeNull();
  });
});

describe("pickLogTaskId", () => {
  it("prefers a failed task, then the first task, then null", () => {
    expect(pickLogTaskId([{ task_id: "a" }, { task_id: "b", state: "Failed" }])).toBe("b");
    expect(pickLogTaskId([{ task_id: "a" }, { task_id: "b" }])).toBe("a");
    expect(pickLogTaskId([])).toBeNull();
  });

  it("does not let a failed task without an id hide a later failed task", () => {
    expect(pickLogTaskId([{ state: "FAILED" }, { task_id: "b", state: "FAILED" }])).toBe("b");
  });

  it("does not let a first task without an id hide a later task", () => {
    expect(pickLogTaskId([{ state: "COMPLETED" }, { task_id: "b" }])).toBe("b");
  });
});
