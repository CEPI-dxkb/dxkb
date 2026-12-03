import { buildRunList } from "@/lib/vaxpipe/run-list";
import { buildRunSnapshot } from "@/lib/vaxpipe/run-progress";
import { isValidSubmissionId, isValidTaskId } from "@/lib/vaxpipe/ids";
import { resultsStage } from "@/lib/vaxpipe/results-stage";
import {
  goweCancel,
  goweRunIds,
  goweSubmission,
  goweSubmissionRows,
  goweTaskLog,
  goweTiming,
  type GoweTimingReport,
} from "../gowe-runs";

const e2eUser = "e2e-test-user@patricbrc.org";

function snapshotOf(id: string) {
  const submission = goweSubmission(id);
  const timing = goweTiming(id, true);
  expect(submission, id).toBeDefined();
  expect(timing, id).toBeDefined();
  return buildRunSnapshot(submission, timing);
}

function allReports(root: GoweTimingReport): GoweTimingReport[] {
  return [root, ...root.children.flatMap(allReports)];
}

describe("GoWe run fixtures, read the way the run page reads them", () => {
  it("a submitted run is flat, with one step running and the rest waiting", () => {
    const { run, progress, steps } = snapshotOf(goweRunIds.submitted);

    expect(run).toMatchObject({
      id: "sub_e2e0001",
      normalizedState: "RUNNING",
      completedAt: null,
      outputState: null,
      error: null,
    });
    expect(progress).toMatchObject({
      total: 4,
      completed: 0,
      running: 1,
      runningStepIds: ["prepare_structure"],
      percent: 0,
    });
    expect(steps.every((node) => node.depth === 0 && node.isLeaf)).toBe(true);
  });

  it("a running run counts a sub-workflow's leaves, not the step that holds them", () => {
    const { run, progress, steps } = snapshotOf(goweRunIds.running);

    expect(run).toMatchObject({ normalizedState: "RUNNING", sample: "sample_running" });
    expect(progress).toEqual({
      total: 4,
      completed: 2,
      failed: 0,
      skipped: 0,
      running: 1,
      finished: 2,
      percent: 50,
      runningStepIds: ["esm_energy"],
    });
    expect(steps.map((node) => [node.key, node.isLeaf])).toEqual([
      ["prepare_structure", true],
      ["esm_branch", false],
      ["esm_branch/sub_e2e_running_child/esm_sample", true],
      ["esm_branch/sub_e2e_running_child/esm_energy", true],
      ["collect_results", true],
    ]);
    const leaf = steps.find((node) => node.stepId === "esm_energy");
    expect(leaf).toMatchObject({
      depth: 1,
      state: "RUNNING",
      ownerSubmissionId: "sub_e2e_running_child",
      logTaskId: "task_e2e_running_energy",
    });
  });

  it("a failed run has its failed leaf in a child and the error's context to match", () => {
    const { run, progress, steps } = snapshotOf(goweRunIds.failed);

    expect(run).toMatchObject({
      normalizedState: "FAILED",
      outputState: null,
      error: {
        code: "TASK_FAILED",
        stepId: "pmpnn_relax",
        taskId: "task_e2e_failed_relax",
        exitCode: 1,
        stderr: expect.stringContaining("Cannot open file") as unknown,
      },
    });
    expect(progress).toMatchObject({ total: 4, completed: 2, failed: 1, percent: 75 });
    expect(steps.find((node) => node.state === "FAILED" && node.isLeaf)).toMatchObject({
      stepId: "pmpnn_relax",
      ownerSubmissionId: "sub_e2e_failed_child",
      logTaskId: "task_e2e_failed_relax",
    });
  });

  it("a completed run expands both branches and is delivered", () => {
    const { run, progress } = snapshotOf(goweRunIds.completed);

    expect(run).toMatchObject({
      normalizedState: "COMPLETED",
      sample: "sample",
      outputState: "delivered",
      outputDestination: "ws:///e2e@bvbrc/home/Vaxpipe/sample",
      completedAt: "2026-12-01T14:30:00Z",
      error: null,
    });
    expect(progress).toMatchObject({ total: 6, completed: 6, percent: 100 });
  });

  it("a cancelled run's steps after the first are skipped, not completed", () => {
    const { run, progress } = snapshotOf(goweRunIds.cancelled);

    expect(run.normalizedState).toBe("CANCELLED");
    expect(progress).toMatchObject({ total: 4, completed: 1, skipped: 3, running: 0 });
  });

  it("an unset completed_at (Go's zero time) is not a finish time", () => {
    expect(snapshotOf(goweRunIds.running).run.completedAt).toBeNull();
    expect(goweSubmission(goweRunIds.running)?.completed_at).toBe("0001-01-01T00:00:00Z");
  });
});

describe("GoWe run fixtures, through the results stage", () => {
  const stage = (id: string, nowMs: number) =>
    resultsStage(snapshotOf(id).run, nowMs);

  it("tells delivered, delivering, slow and failed deliveries apart", () => {
    const completedAt = Date.parse("2026-12-02T07:30:00Z");
    const minute = 60_000;

    expect(stage(goweRunIds.completed, completedAt)).toBe("ready");
    expect(stage(goweRunIds.delivering, completedAt + 5 * minute)).toBe("delivering");
    expect(stage(goweRunIds.delivering, completedAt + 20 * minute)).toBe("delivery-slow");
    expect(stage(goweRunIds.uploadFailed, completedAt)).toBe("delivery-failed");
  });

  it("a failed upload is FAILED with the staging code although every step completed", () => {
    const { run, progress } = snapshotOf(goweRunIds.uploadFailed);

    expect(run).toMatchObject({
      normalizedState: "FAILED",
      outputState: "upload_failed",
      error: { code: "OUTPUT_STAGING_FAILED", message: "workspace output upload failed" },
    });
    expect(progress).toMatchObject({ total: 6, completed: 6, failed: 0 });
  });

  it("has no results yet for a running, failed or cancelled run", () => {
    const now = Date.parse("2026-12-03T00:00:00Z");

    for (const id of [goweRunIds.submitted, goweRunIds.running, goweRunIds.failed, goweRunIds.cancelled]) {
      expect(stage(id, now), id).toBe("none");
    }
  });

  it("a run delivered with null outputs is COMPLETED and delivered, and the stage says ready", () => {
    const submission = goweSubmission(goweRunIds.nullOutputs);
    const completedAt = Date.parse("2026-12-01T10:40:00Z");

    expect(submission).toMatchObject({ state: "COMPLETED", output_state: "delivered", outputs: null });
    // `resultsStage` reads only the run's state, `output_state` and `completed_at`,
    // never `outputs` (the run summary does not carry them), so a delivered run
    // is "ready" however long ago it finished. A null `outputs` is for the
    // results manifest to handle, not for the stage.
    expect(stage(goweRunIds.nullOutputs, completedAt)).toBe("ready");
    expect(stage(goweRunIds.nullOutputs, completedAt + 60 * 60_000)).toBe("ready");
  });
});

describe("GoWe run fixtures, outputs", () => {
  interface OutputFile {
    class: string;
    location: string;
    basename: string;
    size: number;
  }
  interface Outputs {
    frequency_csvs: OutputFile[];
    energy_summary_csvs: OutputFile[];
    energy_samples_csvs: OutputFile[];
    relaxed_structure: OutputFile;
  }
  const outputsOf = (id: string) =>
    goweSubmission(id)?.outputs as Outputs;

  it("a delivered run has a File per branch and kind, at three-slash ws locations", () => {
    const outputs = outputsOf(goweRunIds.completed);

    expect(outputs.frequency_csvs.map((f) => f.basename)).toEqual([
      "sample_esm_frequency.csv",
      "sample_pmpnn_frequency.csv",
    ]);
    expect(outputs.energy_summary_csvs.map((f) => f.basename)).toEqual([
      "sample_esm_energy_delta_by_mutation.csv",
      "sample_pmpnn_energy_delta_by_mutation.csv",
    ]);
    expect(outputs.energy_samples_csvs.map((f) => f.basename)).toEqual([
      "sample_esm_energy_delta_samples.csv",
      "sample_pmpnn_energy_delta_samples.csv",
    ]);
    const files = [
      ...outputs.frequency_csvs,
      ...outputs.energy_summary_csvs,
      ...outputs.energy_samples_csvs,
      outputs.relaxed_structure,
    ];
    for (const entry of files) {
      expect(entry.class).toBe("File");
      expect(entry.size).toBeGreaterThan(0);
      expect(entry.location).toBe(
        `ws:///e2e@bvbrc/home/Vaxpipe/sample/${entry.basename}`,
      );
    }
    expect(outputs.frequency_csvs[0]?.location).toBe(
      "ws:///e2e@bvbrc/home/Vaxpipe/sample/sample_esm_frequency.csv",
    );
  });

  it("keeps the submitted ws:// structure while the inputs point at GoWe's staging directory", () => {
    const submission = goweSubmission(goweRunIds.completed);

    expect(submission).toMatchObject({
      inputs: {
        structure: {
          location: "file:///tmp/gowe-ws-stage/sub_e2e_completed/3ft7.pdb",
        },
      },
      submitted_inputs: {
        sample: "sample",
        chain: "A",
        variants: ["esm", "pmpnn"],
        structure: {
          class: "File",
          location: "ws:///e2e@bvbrc/home/in/3ft7.pdb",
        },
      },
    });
  });

  it("a delivering run's outputs are still GoWe host paths", () => {
    const outputs = outputsOf(goweRunIds.delivering);
    const locations = [
      ...outputs.frequency_csvs,
      ...outputs.energy_summary_csvs,
      ...outputs.energy_samples_csvs,
      outputs.relaxed_structure,
    ].map((entry) => entry.location);

    expect(locations.length).toBeGreaterThan(0);
    for (const location of locations) {
      expect(location).toMatch(/^file:\/\/\//);
    }
  });

  it("a failed upload's outputs mix ws:// and file:// locations", () => {
    const outputs = outputsOf(goweRunIds.uploadFailed);
    const locations = [...outputs.frequency_csvs, ...outputs.energy_samples_csvs].map(
      (entry) => entry.location.slice(0, 5),
    );

    expect(new Set(locations)).toEqual(new Set(["ws://", "file:"]));
  });
});

describe("GoWe run fixtures, list", () => {
  it("is newest first and holds every run the app must drop beside the user's own", () => {
    const rows = goweSubmissionRows();
    const created = rows.map((row) => Date.parse(String(row.created_at)));

    expect([...created].sort((a, b) => b - a)).toEqual(created);
    expect(rows.map((row) => row.id)).toEqual(
      expect.arrayContaining(["sub_e2e_other_user", "sub_vaxpipe_lookalike"]),
    );
  });

  it("gives a run's row the output folder of the run itself, as GoWe's list does", () => {
    const rows = goweSubmissionRows();

    for (const id of Object.values(goweRunIds)) {
      const outputDestination = goweSubmission(id)?.output_destination;
      expect(outputDestination, id).toEqual(expect.stringMatching(/^ws:\/\/\//));
      expect(rows.find((row) => row.id === id)?.output_destination, id).toBe(
        outputDestination,
      );
    }
    expect(
      buildRunList(rows, { userId: e2eUser }).find(
        (item) => item.id === "sub_e2e_completed",
      )?.outputName,
    ).toBe("sample");
  });

  it("is reduced by the app to the user's Vaxpipe runs, newest first", () => {
    const items = buildRunList(goweSubmissionRows(), { userId: e2eUser });

    expect(items.map((item) => item.id)).toEqual([
      "sub_e2e0001",
      "sub_e2e_running",
      "sub_e2e_delivering",
      "sub_e2e_completed",
      "sub_e2e_nulloutputs",
      "sub_e2e_upload_failed",
      "sub_e2e_failed",
      "sub_e2e_cancelled",
    ]);
    expect(items.find((item) => item.id === "sub_e2e_completed")).toMatchObject({
      state: "COMPLETED",
      sample: "sample",
      workflowName: "vaxpipe",
      completedAt: "2026-12-01T14:30:00Z",
    });
    expect(items.find((item) => item.id === "sub_e2e_running")?.completedAt).toBeNull();
  });
});

describe("GoWe run fixtures, ids and task ownership", () => {
  const runIds = Object.values(goweRunIds);

  it("every id and task id passes the route's validation", () => {
    for (const id of runIds) {
      const timing = goweTiming(id, true);
      expect(isValidSubmissionId(id), id).toBe(true);
      for (const report of timing ? allReports(timing) : []) {
        expect(isValidSubmissionId(report.submission.id), report.submission.id).toBe(true);
        for (const taskEntry of report.tasks) {
          expect(isValidTaskId(taskEntry.task_id), taskEntry.task_id).toBe(true);
        }
      }
    }
  });

  it("a task's logs resolve under the owning submission of the snapshot, never under the run", () => {
    for (const id of runIds) {
      const { steps } = snapshotOf(id);
      for (const node of steps) {
        if (node.logTaskId === null) continue;
        expect(
          goweTaskLog(node.ownerSubmissionId, node.logTaskId),
          `${id} ${node.key}`,
        ).toMatchObject({ task_id: node.logTaskId, step_id: node.stepId });
        if (node.ownerSubmissionId !== id) {
          expect(goweTaskLog(id, node.logTaskId), `${id} ${node.key}`).toBeUndefined();
        }
      }
    }
  });

  it("a task without its own log entry exits 0 when it succeeded and has no exit code while it runs", () => {
    // Finished tasks that fall back to empty output (no entry in the log table).
    expect(goweTaskLog("sub_e2e_completed_esm", "task_e2e_completed_esm_sample")).toEqual({
      task_id: "task_e2e_completed_esm_sample",
      step_id: "esm_sample",
      stdout: "",
      stderr: "",
      exit_code: 0,
    });
    expect(goweTaskLog("sub_e2e_completed", "task_e2e_completed_prepare")).toMatchObject({ exit_code: 0 });
    // The task that is still going has its own entry with no exit code; a
    // running task without one falls back to no exit code too.
    expect(goweTaskLog("sub_e2e_running_child", "task_e2e_running_energy")).toMatchObject({
      exit_code: null,
    });
    expect(goweTaskLog("sub_e2e0001", "task_e2e0001_prepare")).toMatchObject({
      stdout: "",
      stderr: "",
      exit_code: null,
    });
    // A skipped task never ran, so it has no exit code either.
    expect(goweTaskLog("sub_e2e_cancelled", "task_e2e_cancelled_esm")).toMatchObject({ exit_code: null });
  });

  it("a failed leaf's logs end where its stderr said the run failed", () => {
    expect(goweTaskLog("sub_e2e_failed_child", "task_e2e_failed_relax")).toMatchObject({
      exit_code: 1,
      stderr: expect.stringContaining("Cannot open file") as unknown,
    });
  });

  it("only a run that is still going can be cancelled, and the count says what stopped", () => {
    expect(goweCancel("sub_e2e_running")).toEqual({
      kind: "cancelled",
      body: {
        id: "sub_e2e_running",
        workflow_name: "vaxpipe",
        state: "CANCELLED",
        steps_cancelled: 3,
        tasks_cancelled: 2,
      },
    });
    expect(goweCancel("sub_e2e0001")).toMatchObject({
      kind: "cancelled",
      body: { steps_cancelled: 4, tasks_cancelled: 1 },
    });
    expect(goweCancel("sub_e2e_completed")).toEqual({ kind: "conflict", state: "COMPLETED" });
    expect(goweCancel("sub_e2e_cancelled")).toEqual({ kind: "conflict", state: "CANCELLED" });
    expect(goweCancel("sub_nope")).toEqual({ kind: "missing" });
  });
});
