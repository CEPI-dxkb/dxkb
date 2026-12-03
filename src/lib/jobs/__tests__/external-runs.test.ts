import type { JobListItem, JobStatus } from "@/types/workspace";

import {
  addExternalRunCounts,
  addExternalRunStatusCounts,
  compareJobsBy,
  filterExternalRuns,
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
    const byApp = compareJobsBy({ field: "app", direction: "asc" });
    expect(ids([vaxpipe, assembly].sort(byApp))).toEqual(["j", "r"]);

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

describe("mergeExternalRuns", () => {
  // Five BV-BRC jobs, newest first, two to a page; the runs fall between them.
  const j1 = job("j1", "2026-12-01T12:00:00Z");
  const j2 = job("j2", "2026-12-01T10:00:00Z");
  const j3 = job("j3", "2026-12-01T08:00:00Z");
  const j4 = job("j4", "2026-12-01T06:00:00Z");
  const j5 = job("j5", "2026-12-01T04:00:00Z");
  const newest = run("newest", "2026-12-01T13:00:00Z");
  const gap = run("gap", "2026-12-01T09:00:00Z");
  const inside = run("inside", "2026-12-01T11:00:00Z");
  const tie = run("tie", "2026-12-01T10:00:00Z");
  const oldest = run("oldest", "2026-12-01T03:00:00Z");
  // Ties j3, the first row of the second page.
  const tieNext = run("tieNext", "2026-12-01T08:00:00Z");

  const page = (
    jobs: JobListItem[],
    offset: number,
    runs: JobListItem[],
    next?: JobListItem | null,
  ) =>
    mergeExternalRuns({
      jobs,
      offset,
      limit: 2,
      totalTasks: 5,
      runs,
      compare: newestFirst,
      next,
    });

  it("is the server's page, untouched, when there are no runs", () => {
    expect(page([j1, j2], 0, [])).toEqual({
      jobs: [j1, j2],
      rowsBefore: 0,
      total: 5,
      pageTotal: 5,
      needsNext: false,
    });
  });

  it("puts a run among the page's rows by the sort, and a run that ties a job after it", () => {
    const merged = page([j1, j2], 0, [inside, tie], j3);

    expect(ids(merged.jobs)).toEqual(["j1", "inside", "j2", "tie"]);
    expect(merged.total).toBe(7);
    expect(merged.pageTotal).toBe(5);
    expect(merged.rowsBefore).toBe(0);
    expect(merged.needsNext).toBe(false);
  });

  it("gives the first page the runs before its first row", () => {
    expect(ids(page([j1, j2], 0, [newest], j3).jobs)).toEqual([
      "newest",
      "j1",
      "j2",
    ]);
  });

  it("holds back a run after the page's last row until the next page's first row is known", () => {
    const pending = page([j1, j2], 0, [gap, oldest]);
    expect(ids(pending.jobs)).toEqual(["j1", "j2"]);
    expect(pending.needsNext).toBe(true);

    // gap sorts between j2 and j3, so it belongs here; oldest sorts after j3, so it is for later.
    const settled = page([j1, j2], 0, [gap, oldest], j3);
    expect(ids(settled.jobs)).toEqual(["j1", "j2", "gap"]);
    expect(settled.needsNext).toBe(false);
  });

  it("shows a run on exactly one page, even one that falls between two pages", () => {
    const runs = [newest, inside, gap, tie, tieNext, oldest];
    const first = page([j1, j2], 0, runs, j3);
    const second = page([j3, j4], 2, runs, j5);
    const third = page([j5], 4, runs, null);

    const shown = [...first.jobs, ...second.jobs, ...third.jobs];
    expect(ids(shown)).toEqual([
      "newest", "j1", "inside", "j2", "tie", "gap",
      // A run that ties the next page's first row goes with that row, after it.
      "j3", "tieNext", "j4",
      "j5", "oldest",
    ]);
    expect(new Set(ids(shown)).size).toBe(shown.length);
    // The list reads in sort order across the pages.
    expect([...shown].sort(newestFirst).map((row) => row.id)).toEqual(ids(shown));
  });

  it("shows a run on exactly one page of an oldest-first list too", () => {
    const a = (id: string, hour: number) =>
      job(id, `2026-12-01T${String(hour).padStart(2, "0")}:00:00Z`);
    const [a1, a2, a3, a4, a5] = [a("a1", 4), a("a2", 6), a("a3", 8), a("a4", 10), a("a5", 12)];
    const early = run("early", "2026-12-01T03:00:00Z");
    const between = run("between", "2026-12-01T07:00:00Z");
    const tiesA3 = run("tiesA3", "2026-12-01T08:00:00Z");
    const late = run("late", "2026-12-01T13:00:00Z");
    const runs = [late, tiesA3, between, early];
    const asc = (jobs: JobListItem[], offset: number, next?: JobListItem | null) =>
      mergeExternalRuns({
        jobs, offset, limit: 2, totalTasks: 5, runs, compare: oldestFirst, next,
      });

    const shown = [
      ...asc([a1, a2], 0, a3).jobs,
      ...asc([a3, a4], 2, a5).jobs,
      ...asc([a5], 4, null).jobs,
    ];

    expect(ids(shown)).toEqual([
      "early", "a1", "a2", "between",
      "a3", "tiesA3", "a4",
      "a5", "late",
    ]);
  });

  it("counts the runs earlier pages showed, so the range carries on from them", () => {
    const runs = [newest, inside, gap, tie];
    expect(page([j1, j2], 0, runs, j3).rowsBefore).toBe(0);
    // newest, inside, tie and gap all sort before j3.
    expect(page([j3, j4], 2, runs, j5).rowsBefore).toBe(4);
  });

  it("does not need the next page's first row on the last page, or when no row follows", () => {
    const last = page([j5], 4, [oldest]);
    expect(last.needsNext).toBe(false);
    expect(ids(last.jobs)).toEqual(["j5", "oldest"]);

    const none = page([j1, j2], 0, [gap, oldest], null);
    expect(ids(none.jobs)).toEqual(["j1", "j2", "gap", "oldest"]);
  });

  it("does not ask for the next row when no run sorts after the page's last row", () => {
    expect(page([j3, j4], 2, [newest, inside]).needsNext).toBe(false);
  });

  it("pages the runs itself when BV-BRC has no row, and counts the runs as the total", () => {
    const only = (offset: number, limit: number) =>
      mergeExternalRuns({
        jobs: [],
        offset,
        limit,
        totalTasks: 0,
        runs: [oldest, newest, gap],
        compare: newestFirst,
      });

    expect(ids(only(0, 2).jobs)).toEqual(["newest", "gap"]);
    expect(ids(only(2, 2).jobs)).toEqual(["oldest"]);
    expect(only(0, 2)).toMatchObject({
      total: 3,
      pageTotal: 3,
      rowsBefore: 0,
      needsNext: false,
    });
  });

  it("adds the runs to the total but shows none on a page past the end of BV-BRC's list", () => {
    const past = mergeExternalRuns({
      jobs: [],
      offset: 10,
      limit: 2,
      totalTasks: 5,
      runs: [gap],
      compare: newestFirst,
    });

    expect(past.jobs).toEqual([]);
    expect(past.total).toBe(6);
    expect(past.pageTotal).toBe(5);
  });

  it("follows the list's direction for an oldest-first sort", () => {
    const a = job("a", "2026-12-01T04:00:00Z");
    const b = job("b", "2026-12-01T08:00:00Z");
    const early = run("early", "2026-12-01T01:00:00Z");
    const between = run("between", "2026-12-01T06:00:00Z");

    const merged = mergeExternalRuns({
      jobs: [a, b],
      offset: 0,
      limit: 2,
      totalTasks: 2,
      runs: [between, early],
      compare: oldestFirst,
    });

    expect(ids(merged.jobs)).toEqual(["early", "a", "between", "b"]);
  });

  it("never mutates its inputs", () => {
    const jobs = [j1, j2];
    const runs = [gap, inside];
    page(jobs, 0, runs, j3);

    expect(ids(jobs)).toEqual(["j1", "j2"]);
    expect(ids(runs)).toEqual(["gap", "inside"]);
  });

  it("places a run by the sorted time when it has no start time: after every job that has one", () => {
    const started = job("started", "2026-12-01T08:00:00Z", {
      start_time: "2026-12-01T08:05:00Z",
    });
    const unstarted = run("unstarted", "2026-12-01T09:00:00Z");
    const merged = mergeExternalRuns({
      jobs: [started],
      offset: 0,
      limit: 25,
      totalTasks: 1,
      runs: [unstarted],
      compare: compareJobsBy({ field: "start_time", direction: "desc" }),
    });

    expect(ids(merged.jobs)).toEqual(["started", "unstarted"]);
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
