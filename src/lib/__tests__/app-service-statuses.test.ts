import { delay, http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcError, jsonRpcHandler } from "@/test-helpers/jsonrpc";
import { AppService } from "@/lib/app-service";
import { compareJobsBy } from "@/lib/jobs/job-sort";
import type { JobListItem } from "@/types/workspace";

const appServiceUrl = "https://app.example.test/services/app_service";
const token = "un=alice@bvbrc|tokenid=t1|sig=s1";

beforeEach(() => {
  vi.stubEnv("APP_SERVICE_URL", appServiceUrl);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function job(
  id: string,
  status: string,
  submitTime: string,
  overrides: Partial<JobListItem> = {},
): JobListItem {
  return {
    id,
    app: "GenomeAssembly2",
    status,
    submit_time: submitTime,
    owner: "alice",
    parameters: {},
    ...overrides,
  } as JobListItem;
}

/** 2026-12-01 at `hour`:00 UTC. */
const at = (hour: number) =>
  `2026-12-01T${String(hour).padStart(2, "0")}:00:00.000Z`;

/** `count` jobs of `status`, newest first, one minute apart from `startMinute` minutes after midnight. */
function jobsOf(status: string, count: number, startMinute = 0): JobListItem[] {
  return Array.from({ length: count }, (_, index) => {
    const minute = startMinute + count - index;
    const time = new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
    return job(`${status}-${String(index)}`, status, time);
  });
}

interface EnumerateCall {
  offset: number;
  limit: number;
  opts: { status?: string } & Record<string, unknown>;
}

/**
 * Answers `enumerate_tasks_filtered` from per-status lists in the backend's own order, paged by
 * `params[0]`/`params[1]` and filtered by `params[2].status`, with that status's count as the
 * total; a status in `failing` answers a JSON-RPC error, to every call or (keyed `status@offset`)
 * to the call from that row.
 */
function answerByStatus(
  byStatus: Record<string, JobListItem[]>,
  failing: Partial<Record<string, string>> = {},
) {
  const { handler, calls } = jsonRpcHandler(appServiceUrl, {
    "AppService.enumerate_tasks_filtered": (call) => {
      const [offset, limit, opts] = call.params as [
        number,
        number,
        { status?: string },
      ];
      const status = opts.status ?? "";
      const failure = failing[status] ?? failing[`${status}@${String(offset)}`];
      if (failure !== undefined) return jsonRpcError(failure);
      const rows = byStatus[status] ?? [];
      return [rows.slice(offset, offset + limit), rows.length];
    },
  });
  server.use(handler);
  return (): EnumerateCall[] =>
    calls.map((call) => {
      const [offset, limit, opts] = call.params as [
        number,
        number,
        EnumerateCall["opts"],
      ];
      return { offset, limit, opts };
    });
}

const newestFirst = { sort_field: "submit_time", sort_order: "desc" } as const;

describe("AppService.enumerateTasksByStatuses", () => {
  let service: AppService;

  beforeEach(() => {
    service = new AppService(token);
  });

  it("one raw status is one call, paged by the backend", async () => {
    const sent = answerByStatus({ completed: jobsOf("completed", 30) });

    const result = await service.enumerateTasksByStatuses({
      offset: 10,
      limit: 5,
      ...newestFirst,
      statuses: ["completed"],
    });

    expect(sent()).toEqual([
      {
        offset: 10,
        limit: 5,
        opts: {
          status: "completed",
          sort_field: "submit_time",
          sort_order: "desc",
        },
      },
    ]);
    expect(result.totalTasks).toBe(30);
    expect(result.jobs.map((row) => row.id)).toEqual([
      "completed-10",
      "completed-11",
      "completed-12",
      "completed-13",
      "completed-14",
    ]);
  });

  it("several statuses: one read per status, merged in sort order, total summed", async () => {
    const byStatus = {
      failed: jobsOf("failed", 7, 0),
      error: jobsOf("error", 4, 3),
      running: jobsOf("running", 5, 1),
    };
    const sent = answerByStatus(byStatus);

    const result = await service.enumerateTasksByStatuses({
      offset: 2,
      limit: 6,
      ...newestFirst,
      app: "GenomeAssembly2",
      statuses: ["running", "failed", "error"],
    });

    const reference = [...byStatus.running, ...byStatus.failed, ...byStatus.error]
      .sort(compareJobsBy({ field: "submit_time", direction: "desc" }))
      .slice(2, 8);
    expect(result.jobs).toEqual(reference);
    expect(result.totalTasks).toBe(16);
    // Page 1 of each status is one call that reads its rows up to the page's end.
    expect(sent()).toHaveLength(3);
    for (const status of ["running", "failed", "error"]) {
      expect(sent()).toContainEqual({
        offset: 0,
        limit: 8,
        opts: {
          status,
          sort_field: "submit_time",
          sort_order: "desc",
          app: "GenomeAssembly2",
        },
      });
    }
  });

  it("deep page reads each status's prefix in 1,000-row chunks, up to its total, and stops early", async () => {
    const sent = answerByStatus({
      failed: jobsOf("failed", 1300),
      error: [],
      running: jobsOf("running", 3000, 2000),
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 2400,
      limit: 200,
      ...newestFirst,
      statuses: ["running", "failed", "error"],
    });

    const reads = (status: string) =>
      sent()
        .filter((call) => call.opts.status === status)
        .map(({ offset, limit }) => [offset, limit]);
    // The first chunk answers the total, so the next reads only the 300 rows left.
    expect(reads("failed")).toEqual([
      [0, 1000],
      [1000, 300],
    ]);
    expect(reads("error")).toEqual([[0, 1000]]);
    expect(reads("running")).toEqual([
      [0, 1000],
      [1000, 1000],
      [2000, 600],
    ]);
    expect(result.totalTasks).toBe(4300);
    expect(result.jobs).toHaveLength(200);
  });

  it("keeps each status's own order on ties", async () => {
    const tied = "2026-12-01T10:00:00.000Z";
    const sent = answerByStatus({
      failed: [job("f-second", "failed", tied), job("f-first", "failed", tied)],
      error: [job("e-1", "error", tied)],
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 0,
      limit: 10,
      ...newestFirst,
      statuses: ["failed", "error"],
    });

    expect(sent()).toHaveLength(2);
    // The backend's order within a status, and the earlier status first across them.
    expect(result.jobs.map((row) => row.id)).toEqual([
      "f-second",
      "f-first",
      "e-1",
    ]);
  });

  it("reads the deepest capped page in two rounds: the first chunk, then the rest in parallel", async () => {
    const rows = jobsOf("running", 6000);
    // Calls past a status's first chunk that are out at once.
    const later = { now: 0, max: 0, calls: 0 };
    server.use(
      http.post(appServiceUrl, async ({ request }) => {
        const body = (await request.json()) as {
          id: number;
          params: [number, number, { status?: string }];
        };
        const [offset, limit, opts] = body.params;
        if (offset > 0) {
          later.calls += 1;
          later.now += 1;
          later.max = Math.max(later.max, later.now);
        }
        await delay(20);
        if (offset > 0) later.now -= 1;
        const own = opts.status === "running" ? rows : [];
        return HttpResponse.json({
          id: body.id,
          jsonrpc: "2.0",
          result: [own.slice(offset, offset + limit), own.length],
        });
      }),
    );

    const result = await service.enumerateTasksByStatuses({
      offset: 4800,
      limit: 200,
      ...newestFirst,
      statuses: ["running", "in-progress"],
    });

    expect(result.jobs).toEqual(rows.slice(4800, 5000));
    expect(result.totalTasks).toBe(6000);
    // Rows 1,000 to 5,000 are four chunks, all out together: one budget, not four in a row.
    expect(later.calls).toBe(4);
    expect(later.max).toBe(4);
  });

  it("fails the whole read when a later chunk fails, with that call's message", async () => {
    answerByStatus(
      { failed: jobsOf("failed", 2500), error: [] },
      { "failed@2000": "the rows from 2,000 could not be read" },
    );

    await expect(
      service.enumerateTasksByStatuses({
        offset: 2400,
        limit: 200,
        ...newestFirst,
        statuses: ["failed", "error"],
      }),
    ).rejects.toThrow("the rows from 2,000 could not be read");
  });

  it.each([
    [
      "statuses of one group",
      ["failed", "error"],
      "A filter on one status group can page through its first 5,000 jobs. Narrow the dates to see older jobs.",
    ],
    [
      "statuses of several groups",
      ["running", "failed"],
      "A filter with more than one status can page through its first 5,000 jobs. Choose a single status, or narrow the dates, to see older jobs.",
    ],
  ])("refuses a read of %s past the cap", async (_label, statuses, message) => {
    const sent = answerByStatus({});

    await expect(
      service.enumerateTasksByStatuses({
        offset: 4900,
        limit: 200,
        ...newestFirst,
        statuses,
      }),
    ).rejects.toThrow(message);
    expect(sent()).toEqual([]);
  });

  it("pages one status past the cap, as deep as the backend goes", async () => {
    const sent = answerByStatus({ completed: [] });

    await service.enumerateTasksByStatuses({
      offset: 9000,
      limit: 200,
      statuses: ["completed"],
    });

    expect(sent()).toEqual([
      { offset: 9000, limit: 200, opts: { status: "completed" } },
    ]);
  });

  it("fails the whole read with the failed call's message, never a partly merged page", async () => {
    answerByStatus(
      { failed: jobsOf("failed", 3) },
      { error: "error status read failed" },
    );

    await expect(
      service.enumerateTasksByStatuses({
        offset: 0,
        limit: 10,
        ...newestFirst,
        statuses: ["failed", "error"],
      }),
    ).rejects.toThrow("error status read failed");
  });

  it("lists a job that changed status between two reads once, from the later status, and counts it once", async () => {
    answerByStatus({
      queued: [job("moving", "queued", at(10)), job("q1", "queued", at(9))],
      running: [job("r1", "running", at(12)), job("moving", "running", at(10))],
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 0,
      limit: 10,
      ...newestFirst,
      statuses: ["queued", "running"],
    });

    expect(result.jobs.map((row) => [row.id, row.status])).toEqual([
      ["r1", "running"],
      ["moving", "running"],
      ["q1", "queued"],
    ]);
    expect(result.totalTasks).toBe(3);
  });

  it("reads further into a status that lost a row to a repeat, so the page stays whole", async () => {
    // Oldest start first: BV-BRC puts the queued jobs (no start time) first.
    const notStarted = (id: string) => job(id, "queued", at(1));
    const sent = answerByStatus({
      queued: [notStarted("q1"), notStarted("moving"), notStarted("q2"), notStarted("q3")],
      running: [
        job("r1", "running", at(1), { start_time: at(2) }),
        job("moving", "running", at(1), { start_time: at(5) }),
      ],
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 0,
      limit: 3,
      sort_field: "start_time",
      sort_order: "asc",
      statuses: ["queued", "running"],
    });

    // Without the extra read, r1 would take the place of q3, which sorts before it.
    expect(result.jobs.map((row) => row.id)).toEqual(["q1", "q2", "q3"]);
    expect(result.totalTasks).toBe(5);
    expect(
      sent()
        .filter((call) => call.opts.status === "queued")
        .map(({ offset, limit }) => [offset, limit]),
    ).toEqual([
      [0, 3],
      [3, 1],
    ]);
  });

  it("names the backend's default order on every read when the request names none, and merges in it", async () => {
    const sent = answerByStatus({
      completed: [job("c30", "completed", at(23)), job("c10", "completed", at(3))],
      failed: [job("f20", "failed", at(13))],
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 0,
      limit: 2,
      statuses: ["completed", "failed"],
    });

    expect(result.jobs.map((row) => row.id)).toEqual(["c30", "f20"]);
    for (const call of sent()) {
      expect(call.opts).toMatchObject({
        sort_field: "submit_time",
        sort_order: "desc",
      });
    }
  });

  it("merges a status without completed times first when sorting by completed time ascending, as BV-BRC orders them", async () => {
    answerByStatus({
      running: [job("r1", "running", at(1)), job("r2", "running", at(2))],
      completed: [
        job("c1", "completed", at(1), { completed_time: at(3) }),
        job("c2", "completed", at(1), { completed_time: at(4) }),
      ],
    });

    const result = await service.enumerateTasksByStatuses({
      offset: 0,
      limit: 3,
      sort_field: "completed_time",
      sort_order: "asc",
      statuses: ["running", "completed"],
    });

    expect(result.jobs.map((row) => row.id)).toEqual(["r1", "r2", "c1"]);
  });
});
