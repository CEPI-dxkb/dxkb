import type { JobListItem, JobStatus } from "@/types/workspace";

import { compareJobsBy, type JobsSort } from "../job-sort";
import { jobsWindow, mergeExternalRuns } from "../external-runs";

/**
 * Pages through random merged lists the way the Jobs page does: each page reads only the BV-BRC
 * rows `jobsWindow` names, from a simulated server that sorts its own rows, and is cut by
 * `mergeExternalRuns`. Seeded, so a failure names a trial that reproduces.
 */

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = () => number;

const pick = <T,>(random: Random, values: readonly T[]): T =>
  values[Math.floor(random() * values.length)];

// Few distinct values, so ties are common.
const times = [
  "2026-12-01T08:00:00Z",
  "2026-12-01T09:00:00Z",
  "2026-12-01T10:00:00Z",
  "2026-12-02T08:00:00Z",
];
const apps = ["GenomeAssembly2", "blast", "Vaxpipe", "variation"];
const statuses: JobStatus[] = ["queued", "running", "completed", "failed"];
const sortFields = ["submit_time", "start_time", "completed_time", "app", "status", "unknown"];
const pageSizes = [1, 2, 3, 5, 7, 25];

function maybeTime(random: Random): string | undefined {
  return random() < 0.35 ? undefined : pick(random, times);
}

function randomJob(random: Random, id: string): JobListItem {
  const startTime = maybeTime(random);
  const completedTime = maybeTime(random);
  return {
    id,
    app: pick(random, apps),
    status: pick(random, statuses),
    submit_time: pick(random, times),
    ...(startTime === undefined ? {} : { start_time: startTime }),
    ...(completedTime === undefined ? {} : { completed_time: completedTime }),
    owner: "test-user",
    parameters: {},
  };
}

function randomRun(random: Random, id: string): JobListItem {
  // A run has no start time, and its submit time can be missing ("").
  const completedTime = maybeTime(random);
  return {
    id,
    app: "Vaxpipe",
    status: pick(random, statuses),
    submit_time: random() < 0.1 ? "" : pick(random, times),
    ...(completedTime === undefined ? {} : { completed_time: completedTime }),
    owner: "",
    parameters: {},
    externalRun: { href: `/services/vaxpipe/runs/${id}` },
  };
}

function shuffled<T>(random: Random, values: readonly T[]): T[] {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

/**
 * A server that disagrees with `compareJobsBy`: a missing time is the smallest value (first when
 * ascending, last when descending), and `app` compares case-sensitively.
 */
function nullsFirstServer(sort: JobsSort) {
  const sign = sort.direction === "asc" ? 1 : -1;
  const key = (job: JobListItem): string | number => {
    switch (sort.field) {
      case "submit_time":
      case "start_time":
      case "completed_time": {
        const value = job[sort.field];
        return value ? Date.parse(value) : Number.NEGATIVE_INFINITY;
      }
      case "app":
        return job.app;
      case "status":
        return job.status;
      default:
        return 0;
    }
  };
  return (a: JobListItem, b: JobListItem) => {
    const keyA = key(a);
    const keyB = key(b);
    if (keyA === keyB) return 0;
    return (keyA < keyB ? -1 : 1) * sign;
  };
}

interface Trial {
  serverJobs: JobListItem[];
  runs: JobListItem[];
  limit: number;
  compare: (a: JobListItem, b: JobListItem) => number;
}

function makeTrial(seed: number, server: "agrees" | "nulls-first"): Trial {
  const random = mulberry32(seed);
  const sort: JobsSort = {
    field: pick(random, sortFields),
    direction: random() < 0.5 ? "asc" : "desc",
  };
  const compare = compareJobsBy(sort);
  const jobs = Array.from({ length: Math.floor(random() * 40) }, (_, index) =>
    randomJob(random, `j${String(index)}`),
  );
  const runs = Array.from({ length: Math.floor(random() * 20) }, (_, index) =>
    randomRun(random, `r${String(index)}`),
  );
  // Rows the server ties come back in an order of its own.
  const serverJobs = shuffled(random, jobs).sort(
    server === "agrees" ? compare : nullsFirstServer(sort),
  );
  return { serverJobs, runs, limit: pick(random, pageSizes), compare };
}

/** Every page, each from only the rows the Jobs page would read for it. */
function pageThrough({ serverJobs, runs, limit, compare }: Trial) {
  const pages: { offset: number; jobs: JobListItem[]; total: number }[] = [];
  for (let offset = 0; offset === 0 || offset < serverJobs.length + runs.length; offset += limit) {
    const read = jobsWindow(offset, limit, runs.length);
    const merged = mergeExternalRuns({
      jobs: serverJobs.slice(read.offset, read.offset + read.limit),
      windowStart: read.offset,
      offset,
      limit,
      totalTasks: serverJobs.length,
      runs,
      compare,
    });
    pages.push({ offset, ...merged });
  }
  return pages;
}

const ids = (rows: readonly JobListItem[]) => rows.map((row) => row.id);
const trialCount = 400;

describe("paging the merged list", () => {
  it("cuts a server that sorts like compareJobsBy into full pages of the sorted union, each row once", () => {
    for (let seed = 1; seed <= trialCount; seed += 1) {
      const trial = makeTrial(seed, "agrees");
      const { serverJobs, runs, limit, compare } = trial;
      const total = serverJobs.length + runs.length;
      const pages = pageThrough(trial);
      const context = `seed ${String(seed)}`;

      // The union, sorted, with a job ahead of a run it ties and the server's order among jobs.
      const expected = [...serverJobs, ...[...runs].sort(compare)].sort(compare);
      const shown = pages.flatMap((page) => page.jobs);
      expect(ids(shown), context).toEqual(ids(expected));
      expect(new Set(ids(shown)).size, context).toBe(total);

      expect(pages.length, context).toBe(Math.max(1, Math.ceil(total / limit)));
      let rowsBefore = 0;
      pages.forEach((page, index) => {
        expect(page.total, context).toBe(total);
        // The "Showing a–b" range starts at the page's offset: the rows earlier pages showed.
        expect(page.offset, context).toBe(rowsBefore);
        const isLast = index === pages.length - 1;
        expect(page.jobs.length, context).toBe(
          isLast ? total - page.offset : limit,
        );
        rowsBefore += page.jobs.length;
      });
    }
  });

  it("keeps each BV-BRC row once and every run at least once when the server sorts missing times first", () => {
    let trialsWithRepeats = 0;
    for (let seed = 1; seed <= trialCount; seed += 1) {
      const trial = makeTrial(seed, "nulls-first");
      const { serverJobs, runs, limit } = trial;
      const pages = pageThrough(trial);
      const context = `seed ${String(seed)}`;
      const shown = pages.flatMap((page) => page.jobs);

      // Every BV-BRC row exactly once, in the server's order.
      expect(
        ids(shown.filter((row) => !row.externalRun)),
        context,
      ).toEqual(ids(serverJobs));
      // Every run at least once, and never twice on one page.
      for (const run of runs) {
        expect(ids(shown), context).toContain(run.id);
      }
      for (const page of pages) {
        expect(new Set(ids(page.jobs)).size, context).toBe(page.jobs.length);
      }
      // A page is a full page, or it took no run and the BV-BRC rows the dip left over.
      pages.slice(0, -1).forEach((page) => {
        if (page.jobs.length !== limit) {
          expect(page.jobs.length, context).toBeGreaterThan(limit);
          expect(page.jobs.some((row) => row.externalRun), context).toBe(false);
        }
      });
      if (shown.length > serverJobs.length + runs.length) trialsWithRepeats += 1;
    }
    // The family does reach the case it is about.
    expect(trialsWithRepeats).toBeGreaterThan(0);
  });
});
