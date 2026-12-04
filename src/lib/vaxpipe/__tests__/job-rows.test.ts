import type { VaxpipeRunListItem } from "../gowe-types";
import {
  jobStatusOfRunState,
  vaxpipeJobApp,
  vaxpipeRunToJob,
} from "../job-rows";

const run: VaxpipeRunListItem = {
  id: "sub_74b49b49",
  state: "COMPLETED",
  sample: "3ft7",
  outputName: null,
  workflowName: "vaxpipe",
  createdAt: "2026-12-02T10:00:00Z",
  completedAt: "2026-12-02T11:30:00Z",
};

describe("vaxpipeRunToJob", () => {
  it("is a Vaxpipe job row that opens the run's own page", () => {
    expect(vaxpipeRunToJob(run)).toEqual({
      id: "sub_74b49b49",
      app: vaxpipeJobApp,
      status: "completed",
      submit_time: "2026-12-02T10:00:00Z",
      completed_time: "2026-12-02T11:30:00Z",
      owner: "",
      parameters: {},
      output_file: "3ft7",
      externalRun: { href: "/services/vaxpipe/runs/sub_74b49b49" },
    });
  });

  it("shows the output name the user gave, not the sample, when the list carries it", () => {
    const row = vaxpipeRunToJob({ ...run, outputName: "t045_second_try" });

    expect(row.output_file).toBe("t045_second_try");
  });

  it("falls back to the sample when the list has no output folder", () => {
    expect(vaxpipeRunToJob(run).output_file).toBe("3ft7");
  });

  it("leaves out what GoWe's list does not give, rather than inventing it", () => {
    const row = vaxpipeRunToJob({
      ...run,
      state: "RUNNING",
      sample: null,
      createdAt: null,
      completedAt: null,
    });

    expect(row.submit_time).toBe("");
    expect(row).not.toHaveProperty("completed_time");
    expect(row).not.toHaveProperty("output_file");
    expect(row).not.toHaveProperty("output_path");
    expect(row).not.toHaveProperty("start_time");
  });

  it("escapes the id in the run's address", () => {
    expect(vaxpipeRunToJob({ ...run, id: "sub_a/b?c" }).externalRun?.href).toBe(
      "/services/vaxpipe/runs/sub_a%2Fb%3Fc",
    );
  });
});

describe("jobStatusOfRunState", () => {
  it.each([
    ["PENDING", "pending"],
    ["RUNNING", "running"],
    ["COMPLETED", "completed"],
    ["FAILED", "failed"],
    ["CANCELLED", "cancelled"],
    ["running", "running"],
  ])("maps %s to %s", (state, status) => {
    expect(jobStatusOfRunState(state)).toBe(status);
  });

  it("calls a state it does not know an error, not a run that can be killed", () => {
    expect(jobStatusOfRunState("SUSPENDED")).toBe("error");
    expect(jobStatusOfRunState("UNKNOWN")).toBe("error");
    expect(jobStatusOfRunState(undefined)).toBe("error");
  });
});
