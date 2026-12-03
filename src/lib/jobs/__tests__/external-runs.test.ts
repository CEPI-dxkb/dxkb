import type { JobListItem, JobStatus } from "@/types/workspace";

import {
  addExternalRunCounts,
  addExternalRunStatusCounts,
  compareJobsBy,
  filterExternalRuns,
  jobsWindow,
  mergeExternalRuns,
  mergeRecentJobs,
} from "../external-runs";

function job(
  id: string,
  submitTime: string,
  overrides: Partial<JobListItem> = {},
): JobListItem {
  return {
    id,
    app: "GenomeAssembly2",
    status: "completed",
    submit_time: submitTime,
    owner: "test-user",
    parameters: {},
    ...overrides,
  };
}

function run(
  id: string,
  submitTime: string,
  overrides: Partial<JobListItem> = {},
): JobListItem {
  return job(id, submitTime, {
    app: "Vaxpipe",
    owner: "",
    externalRun: { href: `/services/vaxpipe/runs/${id}` },
    ...overrides,
  });
}

const newestFirst = compareJobsBy({ field: "submit_time", direction: "desc" });
const oldestFirst = compareJobsBy({ field: "submit_time", direction: "asc" });

const ids = (jobs: readonly JobListItem[]) => jobs.map((row) => row.id);

describe("compareJobsBy", () => {
  it("orders by time in the list's direction", () => {
    const early = job("early", "2026-12-01T08:00:00Z");
    const late = job("late", "2026-12-01T09:00:00Z");

    expect([early, late].sort(newestFirst)).toEqual([late, early]);
    expect([late, early].sort(oldestFirst)).toEqual([early, late]);
  });

  it("ties rows with the same time and rows that cannot be placed", () => {
    expect(
      newestFirst(job("a", "2026-12-01T08:00:00Z"), job("b", "2026-12-01T08:00:00Z")),
    ).toBe(0);
    const byUnknown = compareJobsBy({ field: "nope", direction: "asc" });
    expect(byUnknown(job("a", "2026-12-01T08:00:00Z"), job("b", "2026-12-02T08:00:00Z"))).toBe(0);
  });

  it("puts a row without the sorted time after every row that has it, in both directions", () => {
    const started = job("started", "2026-12-01T08:00:00Z", {
      start_time: "2026-12-01T08:05:00Z",
    });
    const unstarted = run("unstarted", "2026-12-01T09:00:00Z");

    for (const direction of ["asc", "desc"] as const) {
      const compare = compareJobsBy({ field: "start_time", direction });
      expect([unstarted, started].sort(compare)).toEqual([started, unstarted]);
    }
  });

  it("orders by service name without regard to case, and by status", () => {
    const vaxpipe = run("r", "2026-12-01T08:00:00Z");
    const assembly = job("j", "2026-12-01T08:00:00Z");
    // Lower case sorts after upper case in a raw comparison, so only a case-folded one puts it first.
    const blast = job("b", "2026-12-01T08:00:00Z", { app: "blast" });
    const byApp = compareJobsBy({ field: "app", direction: "asc" });
    expect(ids([vaxpipe, assembly].sort(byApp))).toEqual(["j", "r"]);
    expect(ids([vaxpipe, assembly, blast].sort(byApp))).toEqual(["b", "j", "r"]);

    const failed = job("f", "2026-12-01T08:00:00Z", { status: "failed" });
    const running = job("g", "2026-12-01T08:00:00Z", { status: "running" });
    const byStatus = compareJobsBy({ field: "status", direction: "desc" });
    expect(ids([failed, running].sort(byStatus))).toEqual(["g", "f"]);
  });
});

describe("filterExternalRuns", () => {
  const dated = run("dated", "2026-12-02T15:00:00");
  const undated = run("undated", "");

  it("lets every run through with the filters off", () => {
    expect(
      filterExternalRuns([dated, undated], { service: "all" }),
    ).toEqual([dated, undated]);
  });

  it("keeps the runs only for all services or their own", () => {
    expect(filterExternalRuns([dated], { service: "Vaxpipe" })).toEqual([dated]);
    expect(filterExternalRuns([dated], { service: "GenomeAssembly2" })).toEqual([]);
  });

  it("applies the date range as local dates, start inclusive and end exclusive, and drops a run with no date", () => {
    const range = (startTime?: string, endTime?: string) =>
      ids(filterExternalRuns([dated, undated], { service: "all", startTime, endTime }));

    expect(range("2026-12-02", "2026-12-03")).toEqual(["dated"]);
    expect(range("2026-12-03", undefined)).toEqual([]);
    expect(range(undefined, "2026-12-02")).toEqual([]);
    expect(range("2026-12-02", undefined)).toEqual(["dated"]);
  });
});

describe("addExternalRunCounts", () => {
  it("adds each run to its status and its service, leaving the BV-BRC summary alone", () => {
    const summary = {
      taskSummary: { completed: 2, running: 1 },
      appSummary: { GenomeAssembly2: 3 },
    };
    const counted = addExternalRunCounts(summary, [
      run("a", "2026-12-01T08:00:00Z", { status: "running" }),
      run("b", "2026-12-01T09:00:00Z", { status: "failed" }),
    ]);

    expect(counted).toEqual({
      taskSummary: { completed: 2, running: 2, failed: 1 },
      appSummary: { GenomeAssembly2: 3, Vaxpipe: 2 },
    });
    expect(summary.taskSummary).toEqual({ completed: 2, running: 1 });
    expect(summary.appSummary).toEqual({ GenomeAssembly2: 3 });
  });
});

describe("jobsWindow", () => {
  it("reads one row before the page per run, from no further back than the first row", () => {
    expect(jobsWindow(0, 25, 3)).toEqual({ offset: 0, limit: 25 });
    expect(jobsWindow(2, 25, 3)).toEqual({ offset: 0, limit: 27 });
    expect(jobsWindow(50, 25, 3)).toEqual({ offset: 47, limit: 28 });
    expect(jobsWindow(50, 25, 0)).toEqual({ offset: 50, limit: 25 });
  });
});

describe("mergeExternalRuns", () => {
  // Five BV-BRC jobs, newest first, two to a page; the runs fall between them.
  const j1 = job("j1", "2026-12-01T12:00:00Z");
  const j2 = job("j2", "2026-12-01T10:00:00Z");
  const j3 = job("j3", "2026-12-01T08:00:00Z");
  const j4 = job("j4", "2026-12-01T06:00:00Z");
  const j5 = job("j5", "2026-12-01T04:00:00Z");
  const allJobs = [j1, j2, j3, j4, j5];
  const newest = run("newest", "2026-12-01T13:00:00Z");
  const gap = run("gap", "2026-12-01T09:00:00Z");
  const inside = run("inside", "2026-12-01T11:00:00Z");
  const tie = run("tie", "2026-12-01T10:00:00Z");
  const oldest = run("oldest", "2026-12-01T03:00:00Z");
  // Ties j3.
  const tieNext = run("tieNext", "2026-12-01T08:00:00Z");

  /** A page as the Jobs page cuts it: from the BV-BRC rows `jobsWindow` reads. */
  const page = (
    offset: number,
    runs: JobListItem[],
    { jobs = allJobs, limit = 2, compare = newestFirst } = {},
  ) => {
    const read = jobsWindow(offset, limit, runs.length);
    return mergeExternalRuns({
      jobs: jobs.slice(read.offset, read.offset + read.limit),
      windowStart: read.offset,
      offset,
      limit,
      totalTasks: jobs.length,
      runs,
      compare,
    });
  };

  it("is the server's page, untouched, when there are no runs", () => {
    expect(page(0, [])).toEqual({ jobs: [j1, j2], total: 5 });
    expect(page(4, [])).toEqual({ jobs: [j5], total: 5 });
  });

  it("puts a run among the rows by the sort, after a job it ties, and keeps the page to its size", () => {
    const merged = page(0, [inside, tie], { limit: 4 });

    expect(ids(merged.jobs)).toEqual(["j1", "inside", "j2", "tie"]);
    expect(merged.total).toBe(7);
  });

  it("holds exactly a page of rows when the runs sort before every job", () => {
    expect(ids(page(0, [newest, inside]).jobs)).toEqual(["newest", "j1"]);
    expect(ids(page(2, [newest, inside]).jobs)).toEqual(["inside", "j2"]);
    expect(ids(page(4, [newest, inside]).jobs)).toEqual(["j3", "j4"]);
  });

  it("shows every row exactly once across the pages, in sort order", () => {
    const runs = [oldest, tieNext, gap, newest, tie, inside];
    const shown = [0, 2, 4, 6, 8, 10].flatMap((offset) => {
      const merged = page(offset, runs);
      expect(merged.total).toBe(11);
      expect(merged.jobs.length).toBe(offset === 10 ? 1 : 2);
      return merged.jobs;
    });

    expect(ids(shown)).toEqual([
      "newest", "j1", "inside", "j2", "tie", "gap",
      // A run that ties a job goes after it.
      "j3", "tieNext", "j4", "j5", "oldest",
    ]);
  });

  it("shows every row exactly once across the pages of an oldest-first list too", () => {
    const a = (id: string, hour: number) =>
      job(id, `2026-12-01T${String(hour).padStart(2, "0")}:00:00Z`);
    const ascJobs = [a("a1", 4), a("a2", 6), a("a3", 8), a("a4", 10), a("a5", 12)];
    const runs = [
      run("late", "2026-12-01T13:00:00Z"),
      run("tiesA3", "2026-12-01T08:00:00Z"),
      run("between", "2026-12-01T07:00:00Z"),
      run("early", "2026-12-01T03:00:00Z"),
    ];
    const shown = [0, 3, 6].flatMap(
      (offset) =>
        page(offset, runs, { jobs: ascJobs, limit: 3, compare: oldestFirst }).jobs,
    );

    expect(ids(shown)).toEqual([
      "early", "a1", "a2",
      "between", "a3", "tiesA3",
      "a4", "a5", "late",
    ]);
  });

  it("pages the runs itself when BV-BRC has no row, and counts the runs as the total", () => {
    const runs = [oldest, newest, gap];
    expect(ids(page(0, runs, { jobs: [] }).jobs)).toEqual(["newest", "gap"]);
    expect(page(2, runs, { jobs: [] })).toEqual({ jobs: [oldest], total: 3 });
  });

  it("shows nothing on a page past the end of the merged list", () => {
    expect(page(10, [gap])).toEqual({ jobs: [], total: 6 });
  });

  it("never mutates its inputs", () => {
    const runs = [gap, inside];
    page(0, runs);

    expect(ids(allJobs)).toEqual(["j1", "j2", "j3", "j4", "j5"]);
    expect(ids(runs)).toEqual(["gap", "inside"]);
  });

  it("places a run by the sorted time when it has no start time: after every job that has one", () => {
    const started = job("started", "2026-12-01T08:00:00Z", {
      start_time: "2026-12-01T08:05:00Z",
    });
    const unstarted = run("unstarted", "2026-12-01T09:00:00Z");

    expect(
      ids(
        page(0, [unstarted], {
          jobs: [started],
          limit: 25,
          compare: compareJobsBy({ field: "start_time", direction: "desc" }),
        }).jobs,
      ),
    ).toEqual(["started", "unstarted"]);
  });

  it("keeps every BV-BRC row once and loses no run when the server orders rows its own way", () => {
    // The server puts the job with no completed time first, where `compareJobsBy` puts it last.
    const byCompleted = compareJobsBy({ field: "completed_time", direction: "asc" });
    const done = (id: string, hour: number) =>
      job(id, "2026-12-01T00:00:00Z", {
        completed_time: `2026-12-01T${String(hour).padStart(2, "0")}:00:00Z`,
      });
    const serverJobs = [
      job("queued", "2026-12-01T00:00:00Z"),
      done("d1", 1),
      done("d2", 2),
      done("d3", 3),
    ];
    const runs = [
      run("r", "2026-12-01T00:00:00Z", { completed_time: "2026-12-01T01:30:00Z" }),
    ];
    const pages = [0, 1, 2, 3, 4].map(
      (offset) =>
        page(offset, runs, { jobs: serverJobs, limit: 1, compare: byCompleted }).jobs,
    );

    // Against "queued" the run comes first, against d1 after it: the second page takes the
    // BV-BRC rows the dip leaves over and no run, and the run shows twice, never not at all.
    expect(pages.map(ids)).toEqual([["r"], ["queued", "d1"], ["r"], ["d2"], ["d3"]]);
  });
});

// `JobStatus` keeps the test's rows honest about the statuses the page knows.
const statuses: JobStatus[] = ["pending", "running", "completed", "failed"];
describe("a run's status", () => {
  it("counts under the same keys as BV-BRC's summary", () => {
    for (const status of statuses) {
      const counted = addExternalRunCounts(
        { taskSummary: {}, appSummary: {} },
        [run("r", "2026-12-01T08:00:00Z", { status })],
      );
      expect(counted.taskSummary).toEqual({ [status]: 1 });
    }
  });
});

describe("addExternalRunStatusCounts", () => {
  it("adds each run to its status and leaves the BV-BRC counts alone", () => {
    const counts = { completed: 2, running: 1 };

    expect(
      addExternalRunStatusCounts(counts, [
        run("a", "2026-12-01T08:00:00Z", { status: "cancelled" }),
        run("b", "2026-12-01T09:00:00Z", { status: "running" }),
      ]),
    ).toEqual({ completed: 2, running: 2, cancelled: 1 });
    expect(counts).toEqual({ completed: 2, running: 1 });
  });
});

describe("mergeRecentJobs", () => {
  const newestFirst = compareJobsBy({
    field: "submit_time",
    direction: "desc",
  });

  it("keeps the newest rows of the jobs and the runs together", () => {
    const merged = mergeRecentJobs(
      [job("j3", "2026-12-03T00:00:00Z"), job("j1", "2026-12-01T00:00:00Z")],
      [run("r2", "2026-12-02T00:00:00Z"), run("r0", "2026-11-30T00:00:00Z")],
      3,
      newestFirst,
    );

    expect(merged.map((row) => row.id)).toEqual(["j3", "r2", "j1"]);
  });

  it("puts a job ahead of a run it ties with", () => {
    const merged = mergeRecentJobs(
      [job("j", "2026-12-02T00:00:00Z")],
      [run("r", "2026-12-02T00:00:00Z")],
      2,
      newestFirst,
    );

    expect(merged.map((row) => row.id)).toEqual(["j", "r"]);
  });

  it("puts a run with no date last", () => {
    const merged = mergeRecentJobs(
      [job("j", "2026-12-02T00:00:00Z")],
      [run("r", "")],
      2,
      newestFirst,
    );

    expect(merged.map((row) => row.id)).toEqual(["j", "r"]);
  });

  it("is the jobs, cut to the limit, when there are no runs", () => {
    const merged = mergeRecentJobs(
      [job("a", "2026-12-03T00:00:00Z"), job("b", "2026-12-02T00:00:00Z")],
      [],
      1,
      newestFirst,
    );

    expect(merged.map((row) => row.id)).toEqual(["a"]);
  });
});
