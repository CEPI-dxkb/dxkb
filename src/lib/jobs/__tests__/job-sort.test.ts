import type { JobListItem } from "@/types/workspace";

import { compareJobsAsBackend, compareJobsBy } from "../job-sort";

function job(id: string, overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id,
    app: "GenomeAssembly2",
    status: "completed",
    submit_time: "2026-12-01T08:00:00Z",
    owner: "test-user",
    parameters: {},
    ...overrides,
  };
}

const ids = (jobs: readonly JobListItem[]) => jobs.map((row) => row.id);

describe("compareJobsAsBackend", () => {
  const done = job("done", { completed_time: "2026-12-01T09:00:00Z" });
  const running = job("running", { status: "running" });

  it("puts a row without the sorted time first ascending and last descending, as BV-BRC's 1970 default sorts", () => {
    const ascending = compareJobsAsBackend({ field: "completed_time", direction: "asc" });
    const descending = compareJobsAsBackend({ field: "completed_time", direction: "desc" });

    expect(ids([done, running].sort(ascending))).toEqual(["running", "done"]);
    expect(ids([running, done].sort(descending))).toEqual(["done", "running"]);
  });

  it("leaves compareJobsBy's placement, last in both directions, to the run merge", () => {
    const ascending = compareJobsBy({ field: "completed_time", direction: "asc" });

    expect(ids([running, done].sort(ascending))).toEqual(["done", "running"]);
  });

  it("orders present times, service names and statuses as compareJobsBy does, and ties an unknown field", () => {
    const early = job("early", { submit_time: "2026-12-01T07:00:00Z", app: "blast" });
    const late = job("late", { submit_time: "2026-12-01T10:00:00Z", status: "failed" });

    for (const field of ["submit_time", "app", "status"]) {
      for (const direction of ["asc", "desc"] as const) {
        expect(ids([early, late].sort(compareJobsAsBackend({ field, direction })))).toEqual(
          ids([early, late].sort(compareJobsBy({ field, direction }))),
        );
      }
    }
    expect(compareJobsAsBackend({ field: "nope", direction: "asc" })(early, late)).toBe(0);
  });
});
