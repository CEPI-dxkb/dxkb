import type { JobListItem, JobStatus } from "@/types/workspace";
import { getJobViewHref } from "../job-view-href";

function makeJob(overrides: Partial<JobListItem>): JobListItem {
  return {
    id: "123",
    app: "GenomeAssembly2",
    status: "completed",
    submit_time: "2026-11-25T10:00:00Z",
    owner: "user@bvbrc",
    parameters: { output_path: "/user@bvbrc/home/My Jobs", output_file: "run-1" },
    ...overrides,
  };
}

describe("getJobViewHref", () => {
  it.each<JobStatus>(["queued", "pending", "init", "running", "in-progress"])(
    "opens the job page for a %s job of any app",
    (status) => {
      expect(getJobViewHref(makeJob({ status }))).toBe("/jobs/123");
    },
  );

  it("opens the job page for a completed job whose app has a result view", () => {
    expect(getJobViewHref(makeJob({ app: "Homology" }))).toBe("/jobs/123");
  });

  it("opens the job page for a failed job whose app has a result view", () => {
    expect(getJobViewHref(makeJob({ app: "Homology", status: "failed" }))).toBe(
      "/jobs/123",
    );
  });

  it("opens the output folder for a completed job whose app has no result view", () => {
    expect(getJobViewHref(makeJob({}))).toBe(
      "/workspace/user@bvbrc/home/My%20Jobs/run-1",
    );
  });

  it("has nowhere to go for a deleted job, even one with a result view", () => {
    expect(getJobViewHref(makeJob({ status: "deleted" }))).toBeUndefined();
    expect(
      getJobViewHref(makeJob({ app: "Homology", status: "deleted" })),
    ).toBeUndefined();
  });

  it("escapes the job id as one path segment", () => {
    expect(getJobViewHref(makeJob({ id: "a/b?c", status: "running" }))).toBe(
      "/jobs/a%2Fb%3Fc",
    );
  });
});
