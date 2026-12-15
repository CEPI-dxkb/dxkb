import type { JobListItem } from "@/types/workspace";
import {
  nothingToKillText,
  recheckKillJobs,
  stoppedJobsNote,
} from "../kill-recheck";

function job(id: string, status: string, outputFile?: string): JobListItem {
  return {
    id,
    app: "GenomeAssembly2",
    status,
    submit_time: "2026-12-09T09:55:00Z",
    parameters: outputFile ? { output_file: outputFile } : {},
  } as unknown as JobListItem;
}

describe("recheckKillJobs", () => {
  it("leaves out a job a later read shows has stopped, with the status it stopped at", () => {
    const asked = [job("1", "running", "first"), job("2", "queued", "second")];
    const { active, stopped } = recheckKillJobs(asked, [
      job("1", "completed", "first"),
      job("2", "in-progress", "second"),
    ]);
    expect(active.map((j) => j.id)).toEqual(["2"]);
    expect(stopped.map((j) => [j.id, j.status])).toEqual([["1", "completed"]]);
  });

  it("keeps a job no later read shows, for the service to check", () => {
    const asked = [job("1", "running")];
    expect(recheckKillJobs(asked, [])).toEqual({ active: asked, stopped: [] });
  });
});

describe("the stopped-job texts", () => {
  it("name one job, by its output or its id, and count several", () => {
    expect(stoppedJobsNote([job("1", "failed", "my assembly")])).toBe(
      "my assembly has already stopped, so it is left out.",
    );
    expect(stoppedJobsNote([job("1", "failed"), job("2", "completed")])).toBe(
      "2 of the selected jobs have already stopped, so they are left out.",
    );
    expect(nothingToKillText([job("7", "completed")])).toBe(
      "Job 7 has already stopped, so nothing was killed.",
    );
    expect(nothingToKillText([job("1", "failed"), job("2", "completed")])).toBe(
      "These 2 jobs have already stopped, so nothing was killed.",
    );
  });
});
