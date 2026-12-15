import { delay, http, HttpResponse } from "msw";

import {
  clearTestCookies,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";
import { neverRespond } from "@/test-helpers/upstream-failures";
import { clearAccountCaches } from "@/lib/account-caches";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";

import { GET, POST } from "../route";

const goweUrl = "https://gowe.test/api/v1";

const body = {
  structure: "/user@bvbrc/home/3ft7.pdb",
  sample: "3ft7",
  variants: ["esm", "pmpnn", "indes"],
  iterations: 200,
  mutations: 20,
  nstruct: 20,
  chain: "A",
  relax_seed: 1,
  seed_offset: 0,
  control_seed: 1,
  mutation_list_mode: "per_mutation",
  control_mode: "per_mutation",
  output_path: "/user@bvbrc/home/results",
  output_file: "run-1",
};

describe("POST /api/vaxpipe/submissions", () => {
  beforeEach(() => {
    setTestSession({ token: "un=u@bvbrc|sig", userId: "u@bvbrc" });
    process.env.GOWE_API_URL = goweUrl;
    delete process.env.VAXPIPE_GOWE_WORKFLOW_ID;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete process.env.GOWE_API_URL;
    vi.restoreAllMocks();
  });

  it("asks an anonymous caller to sign in", async () => {
    clearTestCookies();
    const response = await POST(mockNextRequest({ method: "POST", body }), {});
    expect(response.status).toBe(401);
  });

  it("rejects parameters the form's schema would reject, without calling GoWe", async () => {
    const response = await POST(
      mockNextRequest({ method: "POST", body: { ...body, iterations: 9999 } }),
      {},
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Iterations must be a whole number between 1 and 500",
      code: "validation",
    });
  });

  it("rejects a chain other than A", async () => {
    const response = await POST(
      mockNextRequest({ method: "POST", body: { ...body, chain: "B" } }),
      {},
    );
    expect(response.status).toBe(400);
  });

  it("submits to GoWe and answers with the submission id as the job id", async () => {
    server.use(
      http.get(`${goweUrl}/workflows`, () =>
        HttpResponse.json({
          status: "ok",
          data: { workflows: [{ id: "wf_1", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }] },
          pagination: { has_more: false },
        }),
      ),
      http.post(`${goweUrl}/submissions`, () =>
        HttpResponse.json({ status: "ok", data: { id: "sub_9" } }),
      ),
    );

    const response = await POST(mockNextRequest({ method: "POST", body }), {});

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      job: [{ id: "sub_9" }],
      workflow_id: "wf_1",
    });
  });

  it("answers a GoWe outage with its status and cause", async () => {
    server.use(
      http.get(`${goweUrl}/workflows`, () =>
        HttpResponse.json({ error: "down" }, { status: 503 }),
      ),
    );

    const response = await POST(mockNextRequest({ method: "POST", body }), {});

    expect(response.status).toBe(503);
    const reply = (await response.json()) as { error: string };
    expect(reply.error).toContain("The GoWe workflow service is unavailable");
  });
});

describe("GET /api/vaxpipe/submissions", () => {
  const listUrl = `${goweUrl}/submissions`;
  const token = "un=u@bvbrc|sig";

  const page = (rows: unknown[], hasMore: boolean) =>
    HttpResponse.json({
      status: "ok",
      data: { submissions: rows },
      pagination: { has_more: hasMore },
    });

  const row = (id: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
    id,
    state: "COMPLETED",
    workflow_name: "vaxpipe",
    submitted_by: "u@bvbrc",
    created_at: createdAt,
    labels: { sample: id },
    ...extra,
  });

  const invoke = () =>
    GET(mockNextRequest({ url: "http://localhost:3019/api/vaxpipe/submissions" }), {});

  beforeEach(() => {
    clearAccountCaches();
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    clearAccountCaches();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("asks GoWe for the newest vaxpipe submissions and answers the user's runs", async () => {
    const seen: { search: string; authorization: string | null }[] = [];
    server.use(
      http.get(listUrl, ({ request }) => {
        seen.push({
          search: new URL(request.url).search,
          authorization: request.headers.get("authorization"),
        });
        return page([row("sub_1", "2026-12-01T00:00:00Z")], false);
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      runs: [
        {
          id: "sub_1",
          state: "COMPLETED",
          sample: "sub_1",
          outputName: null,
          workflowName: "vaxpipe",
          createdAt: "2026-12-01T00:00:00Z",
          completedAt: null,
        },
      ],
      hasMore: false,
    });
    expect(seen).toEqual([
      {
        search: "?search=vaxpipe&sort=created_at&dir=desc&limit=100&offset=0",
        authorization: token,
      },
    ]);
  });

  it("merges the pages while GoWe says there are more", async () => {
    const offsets: string[] = [];
    server.use(
      http.get(listUrl, ({ request }) => {
        const offset = new URL(request.url).searchParams.get("offset") ?? "";
        offsets.push(offset);
        return offset === "0"
          ? page([row("sub_old", "2026-11-01T00:00:00Z")], true)
          : page([row("sub_new", "2026-12-01T00:00:00Z")], false);
      }),
    );

    const response = await invoke();

    const body = (await response.json()) as {
      runs: VaxpipeRunListItem[];
      hasMore: boolean;
    };
    expect(offsets).toEqual(["0", "100"]);
    expect(body.runs.map((run) => run.id)).toEqual(["sub_new", "sub_old"]);
    expect(body.hasMore).toBe(false);
  });

  it("stops after five pages and says there are more", async () => {
    const offsets: string[] = [];
    server.use(
      http.get(listUrl, ({ request }) => {
        const offset = new URL(request.url).searchParams.get("offset") ?? "";
        offsets.push(offset);
        return page([row(`sub_${offset}`, "2026-12-01T00:00:00Z")], true);
      }),
    );

    const response = await invoke();

    const body = (await response.json()) as {
      runs: VaxpipeRunListItem[];
      hasMore: boolean;
    };
    expect(offsets).toEqual(["0", "100", "200", "300", "400"]);
    expect(body.runs).toHaveLength(5);
    expect(body.hasMore).toBe(true);
  });

  describe("a GoWe that does not report has_more, or ignores limit", () => {
    const withoutPagination = (rows: unknown[]) =>
      HttpResponse.json({ status: "ok", data: { submissions: rows } });

    const rowsOf = (count: number, prefix: string) =>
      Array.from({ length: count }, (_unused, index) => ({
        id: `${prefix}_${String(index)}`,
        state: "COMPLETED",
        workflow_name: "vaxpipe",
        submitted_by: "u@bvbrc",
        created_at: "2026-12-01T00:00:00Z",
      }));

    it("keeps one page, stops, and says there are more when GoWe ignores limit and answers every row", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          offsets.push(new URL(request.url).searchParams.get("offset") ?? "");
          return page(rowsOf(300_000, "sub"), false);
        }),
      );

      const response = await invoke();

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };
      expect(body.runs).toHaveLength(100);
      expect(body.hasMore).toBe(true);
      // A GoWe that ignores limit most likely ignores offset: no repeat of the same rows.
      expect(offsets).toEqual(["0"]);
    });

    it("reads the next page after a full page that has no has_more", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          return withoutPagination(
            offset === "0" ? rowsOf(100, "first") : rowsOf(3, "second"),
          );
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100"]);
      expect(body.runs).toHaveLength(103);
      expect(body.hasMore).toBe(false);
    });

    it("says there are more when five full pages come with no has_more", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          return withoutPagination(rowsOf(100, `p${offset}`));
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100", "200", "300", "400"]);
      expect(body.runs).toHaveLength(500);
      expect(body.hasMore).toBe(true);
    });

    it("stops at a page that adds no run it has not already read, and says there may be more (limit honoured, offset ignored)", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          offsets.push(new URL(request.url).searchParams.get("offset") ?? "");
          // The same 100 rows whatever the offset.
          return withoutPagination(rowsOf(100, "same"));
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100"]);
      expect(body.runs).toHaveLength(100);
      expect(new Set(body.runs.map((run) => run.id)).size).toBe(100);
      expect(body.hasMore).toBe(true);
    });

    it("stops the same way when GoWe says has_more on every repeated page", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          offsets.push(new URL(request.url).searchParams.get("offset") ?? "");
          return page(rowsOf(3, "same"), true);
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100"]);
      expect(body.runs).toHaveLength(3);
      expect(body.hasMore).toBe(true);
    });

    it("believes an explicit has_more: true on an empty page, and asks for no page after it", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          return page(offset === "0" ? rowsOf(100, "full") : [], true);
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100"]);
      expect(body.runs).toHaveLength(100);
      expect(body.hasMore).toBe(true);
    });

    it("keeps paging while each page adds a run, even when it also repeats one", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          // Each page repeats the last row of the one before and adds one.
          return page(
            offset === "0"
              ? rowsOf(2, "a")
              : offset === "100"
                ? [...rowsOf(2, "a").slice(1), ...rowsOf(1, "b")]
                : rowsOf(1, "b"),
            offset !== "200",
          );
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0", "100", "200"]);
      expect(body.runs.map((run) => run.id).sort()).toEqual(["a_0", "a_1", "b_0"]);
      expect(body.hasMore).toBe(false);
    });

    it("stops after a short page that has no has_more", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          offsets.push(new URL(request.url).searchParams.get("offset") ?? "");
          return withoutPagination(rowsOf(99, "short"));
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0"]);
      expect(body.runs).toHaveLength(99);
      expect(body.hasMore).toBe(false);
    });

    it("believes an explicit has_more: false on a full page", async () => {
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          offsets.push(new URL(request.url).searchParams.get("offset") ?? "");
          return page(rowsOf(100, "full"), false);
        }),
      );

      const body = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };

      expect(offsets).toEqual(["0"]);
      expect(body.runs).toHaveLength(100);
      expect(body.hasMore).toBe(false);
    });
  });

  describe("the budget shared by every page", () => {
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);

    /** The route's budget is the first `AbortSignal.timeout` it asks for; each page's own call budget is a later one and keeps its full length. */
    function shrinkListingBudget(ms: number) {
      let calls = 0;
      vi.spyOn(AbortSignal, "timeout").mockImplementation((requested) => {
        calls += 1;
        return realTimeout(calls === 1 ? ms : requested);
      });
    }

    it("answers with the pages read and hasMore when the budget ends while a later page is pending", async () => {
      shrinkListingBudget(150);
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          return offset === "0"
            ? page([row("sub_1", "2026-12-01T00:00:00Z")], true)
            : neverRespond();
        }),
      );

      const response = await invoke();

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };
      expect(body.runs.map((run) => run.id)).toEqual(["sub_1"]);
      expect(body.hasMore).toBe(true);
      expect(offsets).toEqual(["0", "100"]);
    });

    it("reads no further page once the budget is spent", async () => {
      shrinkListingBudget(50);
      const offsets: string[] = [];
      server.use(
        http.get(listUrl, async ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset") ?? "";
          offsets.push(offset);
          await delay(120);
          return page([row(`sub_${offset}`, "2026-12-01T00:00:00Z")], true);
        }),
      );

      const response = await invoke();

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        runs: VaxpipeRunListItem[];
        hasMore: boolean;
      };
      // The first page answered after the budget was gone; no second page was asked for.
      expect(body.runs.map((run) => run.id)).toEqual(["sub_0"]);
      expect(body.hasMore).toBe(true);
      expect(offsets).toEqual(["0"]);
    });

    it("still fails the list with GoWe's own error when a later page fails inside the budget", async () => {
      shrinkListingBudget(5_000);
      server.use(
        http.get(listUrl, ({ request }) =>
          new URL(request.url).searchParams.get("offset") === "0"
            ? page([row("sub_1", "2026-12-01T00:00:00Z")], true)
            : HttpResponse.json(
                { error: { code: "internal", message: "list failed" } },
                { status: 500 },
              ),
        ),
      );

      const response = await invoke();

      expect(response.status).toBe(502);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body).not.toHaveProperty("runs");
      expect(body.error).toContain("list failed");
    });
  });

  it("drops other workflows and, for a GoWe admin, other users' runs", async () => {
    server.use(
      http.get(listUrl, () =>
        page(
          [
            row("sub_mine", "2026-12-01T00:00:00Z"),
            row("sub_legacy_realm", "2026-11-30T00:00:00Z", {
              submitted_by: "U@patricbrc.org",
            }),
            row("sub_blast", "2026-12-02T00:00:00Z", { workflow_name: "blast" }),
            row("sub_theirs", "2026-12-03T00:00:00Z", { submitted_by: "other@bvbrc" }),
          ],
          false,
        ),
      ),
    );

    const response = await invoke();

    const body = (await response.json()) as { runs: VaxpipeRunListItem[] };
    expect(body.runs.map((run) => run.id)).toEqual(["sub_mine", "sub_legacy_realm"]);
  });

  it("answers an empty list as such", async () => {
    server.use(http.get(listUrl, () => page([], false)));

    const response = await invoke();

    await expect(response.json()).resolves.toEqual({ runs: [], hasMore: false });
  });

  it("reads a list sent as a bare array", async () => {
    server.use(
      http.get(listUrl, () =>
        HttpResponse.json({
          status: "ok",
          data: [row("sub_1", "2026-12-01T00:00:00Z")],
          pagination: { has_more: false },
        }),
      ),
    );

    const response = await invoke();

    const body = (await response.json()) as { runs: VaxpipeRunListItem[] };
    expect(body.runs.map((run) => run.id)).toEqual(["sub_1"]);
  });

  it("asks an anonymous caller to sign in, without calling GoWe", async () => {
    clearTestCookies();
    const calls = vi.fn();
    server.use(
      http.get(listUrl, () => {
        calls();
        return page([], false);
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      code: "session_expired",
    });
    expect(calls).not.toHaveBeenCalled();
  });

  it("answers 502 when a page holds no list of submissions", async () => {
    server.use(
      http.get(listUrl, () =>
        HttpResponse.json({ status: "ok", data: { total: 3 } }),
      ),
    );

    const response = await invoke();

    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: string }).error).toContain(
      "The GoWe workflow service",
    );
  });

  describe("per-user TTL cache", () => {
    it("reuses a cached list within 10 s and refetches after TTL expiry", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      let calls = 0;
      server.use(
        http.get(listUrl, () => {
          calls += 1;
          return page([row(`sub_${String(calls)}`, "2026-12-01T00:00:00Z")], false);
        }),
      );

      const first = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(first.runs.map((r) => r.id)).toEqual(["sub_1"]);
      expect(calls).toBe(1);

      vi.advanceTimersByTime(9_999);
      const cached = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(cached.runs.map((r) => r.id)).toEqual(["sub_1"]);
      expect(calls).toBe(1);

      vi.advanceTimersByTime(1);
      const refreshed = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(refreshed.runs.map((r) => r.id)).toEqual(["sub_2"]);
      expect(calls).toBe(2);
      vi.useRealTimers();
    });

    it("never shares cached runs across different users or tokens", async () => {
      let calls = 0;
      server.use(
        http.get(listUrl, ({ request }) => {
          calls += 1;
          const auth = request.headers.get("authorization");
          const owner = auth === token ? "u@bvbrc" : "other@bvbrc";
          return page(
            [row(`sub_${String(calls)}`, "2026-12-01T00:00:00Z", { submitted_by: owner })],
            false,
          );
        }),
      );

      const userOne = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(userOne.runs.map((r) => r.id)).toEqual(["sub_1"]);

      setTestSession({ token: "un=other@bvbrc|sig2", userId: "other@bvbrc" });
      const userTwo = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(userTwo.runs.map((r) => r.id)).toEqual(["sub_2"]);
      expect(calls).toBe(2);
    });

    it("invalidates the caller's cached list when POST submits a new run", async () => {
      let listCalls = 0;
      server.use(
        http.get(listUrl, () => {
          listCalls += 1;
          return page([row(`sub_${String(listCalls)}`, "2026-12-01T00:00:00Z")], false);
        }),
        http.get(`${goweUrl}/workflows`, () =>
          HttpResponse.json({
            status: "ok",
            data: [{ id: "wf_1", name: "vaxpipe" }],
          }),
        ),
        http.post(`${goweUrl}/submissions`, () =>
          HttpResponse.json({
            status: "ok",
            data: { id: "sub_new", workflow_id: "wf_1" },
          }),
        ),
      );

      const before = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(before.runs.map((r) => r.id)).toEqual(["sub_1"]);

      const submitResponse = await POST(
        mockNextRequest({
          method: "POST",
          url: "http://localhost:3019/api/vaxpipe/submissions",
          body,
        }),
        {},
      );
      expect(submitResponse.status).toBe(200);

      const after = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(after.runs.map((r) => r.id)).toEqual(["sub_2"]);
      expect(listCalls).toBe(2);
    });

    it("does not repopulate the cache when an in-flight GET finishes after POST invalidation", async () => {
      let listCalls = 0;
      let releaseFirstList!: () => void;
      const firstListStarted = new Promise<void>((resolve) => {
        server.use(
          http.get(listUrl, async () => {
            listCalls += 1;
            const callNumber = listCalls;
            if (callNumber === 1) {
              resolve();
              await new Promise<void>((done) => {
                releaseFirstList = done;
              });
              return page([row("sub_stale", "2026-12-01T00:00:00Z")], false);
            }
            return page([row("sub_fresh", "2026-12-02T00:00:00Z")], false);
          }),
          http.get(`${goweUrl}/workflows`, () =>
            HttpResponse.json({
              status: "ok",
              data: [{ id: "wf_1", name: "vaxpipe" }],
            }),
          ),
          http.post(`${goweUrl}/submissions`, () =>
            HttpResponse.json({
              status: "ok",
              data: { id: "sub_new", workflow_id: "wf_1" },
            }),
          ),
        );
      });

      const inFlightGet = invoke();
      await firstListStarted;

      const submitResponse = await POST(
        mockNextRequest({
          method: "POST",
          url: "http://localhost:3019/api/vaxpipe/submissions",
          body,
        }),
        {},
      );
      expect(submitResponse.status).toBe(200);

      releaseFirstList();
      const firstBody = (await (await inFlightGet).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(firstBody.runs.map((r) => r.id)).toEqual(["sub_stale"]);

      const after = (await (await invoke()).json()) as {
        runs: VaxpipeRunListItem[];
      };
      expect(after.runs.map((r) => r.id)).toEqual(["sub_fresh"]);
      expect(listCalls).toBe(2);
    });
  });

  describeGoweFailures({ method: "get", urls: [listUrl], invoke });
});
