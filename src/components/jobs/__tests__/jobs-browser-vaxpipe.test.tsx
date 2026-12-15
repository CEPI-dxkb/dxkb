import {
  act,
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { server } from "@/test-helpers/msw-server";
import { stubMatchMedia } from "@/test-helpers/match-media";
import {
  createUiPreferencesWrapper,
  nextRefetchInterval,
} from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { JobsBrowser } from "../jobs-browser";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

const pushSpy = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => ({
  ...(await (await import("@/test-helpers/history-navigation")).historyNavigationMock({
    pathname: "/jobs",
  })),
  useRouter: () => ({ push: pushSpy }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

stubResizableGeometry(800);

// The browser stacks its details panel below `md` (`useStackedLayout`), reading `matchMedia`,
// which jsdom lacks: every query unmatched, these tests run wide, side by side.
beforeEach(() => {
  stubMatchMedia();
});

// The page waits on three requests, and its rows stay skeleton cells until all three
// answer; on a loaded CI runner that can pass the 1 s default of `waitFor` and `findBy*`.
const asyncUtilTimeoutMs = 5_000;
configure({ asyncUtilTimeout: asyncUtilTimeoutMs });

const runsUrl = "/api/vaxpipe/submissions";
const listUrl = "/api/services/app-service/jobs/enumerate-tasks-filtered";
const summaryUrl = "/api/services/app-service/jobs/summary";

function bvbrcJob(id: string, submitTime: string, name: string) {
  return {
    id,
    app: "GenomeAssembly2",
    status: "completed",
    submit_time: submitTime,
    owner: "test-user",
    parameters: { output_file: name },
  };
}

function goweRun(
  id: string,
  state: string,
  createdAt: string,
  sample: string,
) {
  return {
    id,
    state,
    sample,
    workflowName: "vaxpipe",
    createdAt,
    completedAt: null,
  };
}

function runsAnswer(runs: ReturnType<typeof goweRun>[]) {
  return () => HttpResponse.json({ runs, hasMore: false });
}

function summary(counts: Record<string, number> = { completed: 2 }) {
  return () =>
    HttpResponse.json({
      taskSummary: counts,
      appSummary: { GenomeAssembly2: 2 },
    });
}

function renderBrowser() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Preferences = createUiPreferencesWrapper();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <Preferences>{children}</Preferences>
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(<JobsBrowser />, { wrapper: Wrapper }) };
}

function rowNames() {
  const table = screen.getByRole("region", { name: "Jobs list" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    // The cells after the checkbox: Status, ID, Service, then Output Name.
    .map((row) => within(row).getAllByRole("cell")[4]?.textContent ?? "");
}

preloadFileTableBody();

beforeEach(() => {
  history.replaceState(null, "", "/jobs");
  pushSpy.mockClear();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

describe("JobsBrowser with Vaxpipe runs", () => {
  it("lists a run among the jobs, newest first, as a Vaxpipe row", async () => {
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [
            bvbrcJob("9000002", "2026-12-02T12:00:00Z", "newer assembly"),
            bvbrcJob("9000001", "2026-12-02T08:00:00Z", "older assembly"),
          ],
          totalTasks: 2,
        }),
      ),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
    );

    renderBrowser();

    await waitFor(() => {
      expect(rowNames()).toEqual(["newer assembly", "3ft7", "older assembly"]);
    });
    expect(screen.getByText("Showing 1-3 of 3 jobs")).toBeInTheDocument();
    const runRow = screen.getByRole("row", { name: /sub_run1/ });
    expect(within(runRow).getByText("Vaxpipe")).toBeInTheDocument();
    expect(within(runRow).getByText("Running")).toBeInTheDocument();
  });

  it("counts the runs in the status summary and in the service filter, and lists them under it", async () => {
    history.replaceState(null, "", "/jobs?service=Vaxpipe");
    const requested: { app?: string }[] = [];
    server.use(
      http.post(summaryUrl, summary({ completed: 2, running: 1 })),
      http.post(listUrl, async ({ request }) => {
        requested.push((await request.json()) as { app?: string });
        // BV-BRC has no job of the Vaxpipe app.
        return HttpResponse.json({ jobs: [], totalTasks: 0 });
      }),
      http.get(
        runsUrl,
        runsAnswer([
          goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7"),
          goweRun("sub_run2", "FAILED", "2026-12-02T09:00:00Z", "6xyz"),
        ]),
      ),
    );

    renderBrowser();

    expect(
      await screen.findByRole("button", { name: "2 running" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 failed" })).toBeInTheDocument();
    await waitFor(() => {
      expect(rowNames()).toEqual(["3ft7", "6xyz"]);
    });
    expect(requested[0]).toMatchObject({ app: "Vaxpipe" });

    // The Filters menu opens on the picked service, which counts both runs.
    await userEvent.click(
      screen.getByRole("button", { name: "Filters, 1 active" }),
    );
    const vaxpipe = within(
      await screen.findByRole("listbox", { name: "Service values" }),
    ).getByRole("option", { name: /Vaxpipe/ });
    expect(vaxpipe).toHaveAttribute("aria-selected", "true");
    expect(vaxpipe).toHaveTextContent("2");
  });

  it("lists only the runs in the picked statuses, beside the server-filtered jobs", async () => {
    history.replaceState(null, "", "/jobs?status=failed");
    const requested: { statuses?: string[] }[] = [];
    server.use(
      http.post(summaryUrl, summary({ failed: 1 })),
      http.post(listUrl, async ({ request }) => {
        requested.push((await request.json()) as { statuses?: string[] });
        return HttpResponse.json({ jobs: [], totalTasks: 0 });
      }),
      http.get(
        runsUrl,
        runsAnswer([
          goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7"),
          goweRun("sub_run2", "FAILED", "2026-12-02T09:00:00Z", "6xyz"),
        ]),
      ),
    );

    renderBrowser();

    await waitFor(() => {
      expect(rowNames()).toEqual(["6xyz"]);
    });
    expect(screen.getByText("Showing 1-1 of 1 jobs")).toBeInTheDocument();
    expect(requested[0]).toMatchObject({ statuses: ["failed"] });
  });

  it("is the whole list when BV-BRC has no job, and says how many there are", async () => {
    server.use(
      http.post(summaryUrl, summary({})),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
      http.get(
        runsUrl,
        runsAnswer([
          goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7"),
          goweRun("sub_run2", "FAILED", "2026-12-02T09:00:00Z", "6xyz"),
        ]),
      ),
    );

    renderBrowser();

    await waitFor(() => {
      expect(rowNames()).toEqual(["3ft7", "6xyz"]);
    });
    expect(screen.getByText("Showing 1-2 of 2 jobs")).toBeInTheDocument();
    expect(screen.queryByText(/no jobs/i)).toBeNull();
  });

  it("opens the run's own page on double-click, even while it is running", async () => {
    server.use(
      http.post(summaryUrl, summary({})),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
    );
    renderBrowser();

    const row = await screen.findByRole("row", { name: /sub_run1/ });
    await userEvent.dblClick(row);

    expect(pushSpy).toHaveBeenCalledWith("/services/vaxpipe/runs/sub_run1");
    expect(screen.queryByText("Job not found")).toBeNull();
  });

  it("cancels a selected run with Kill, once confirmed, through GoWe and not the BV-BRC kill", async () => {
    const cancelled: string[] = [];
    let bvbrcKilled = false;
    server.use(
      http.post(summaryUrl, summary({})),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
      http.post("/api/vaxpipe/submissions/:id/cancel", ({ params }) => {
        cancelled.push(String(params.id));
        return HttpResponse.json({
          id: String(params.id),
          state: "CANCELLED",
          stepsCancelled: 2,
          tasksCancelled: 1,
        });
      }),
      http.post("/api/services/app-service/jobs/kill", () => {
        bvbrcKilled = true;
        return HttpResponse.json({ success: true });
      }),
    );
    renderBrowser();

    await userEvent.click(await screen.findByRole("row", { name: /sub_run1/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Kill (1 selected)" }),
    );
    expect(cancelled).toEqual([]);
    await userEvent.click(
      within(
        await screen.findByRole("alertdialog", { name: "Kill this job?" }),
      ).getByRole("button", { name: "Kill" }),
    );

    await waitFor(() => {
      expect(cancelled).toEqual(["sub_run1"]);
    });
    expect(bvbrcKilled).toBe(false);
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "Cancel requested for run sub_run1",
      );
    });
  });

  it("says a run cannot be rerun, and the details link to the run page instead of BV-BRC output", async () => {
    server.use(
      http.post(summaryUrl, summary({})),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
    );
    renderBrowser();

    await userEvent.click(await screen.findByRole("row", { name: /sub_run1/ }));

    expect(await screen.findByRole("link", { name: "Open run page" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub_run1",
    );
    expect(screen.getByRole("button", { name: "Rerun" })).toHaveAccessibleDescription(
      "Vaxpipe runs cannot be rerun here",
    );
    expect(screen.getByRole("button", { name: "View" })).toHaveAccessibleDescription(
      "Open the Vaxpipe run page",
    );
  });

  it("keeps the BV-BRC jobs and says the runs are missing when GoWe does not answer, then lists them on Retry", async () => {
    let goweUp = false;
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () =>
        goweUp
          ? HttpResponse.json({
              runs: [goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7")],
              hasMore: false,
            })
          : HttpResponse.json(
              { error: "GoWe did not respond within 30 s.", code: "upstream_timeout" },
              { status: 504 },
            ),
      ),
    );
    renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    expect(
      await screen.findByText("Could not load Vaxpipe runs"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/GoWe did not respond within 30 s\. Your Vaxpipe runs are not in this list\./),
    ).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();

    goweUp = true;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(rowNames()).toEqual(["3ft7", "an assembly"]);
    });
    expect(screen.queryByText("Could not load Vaxpipe runs")).toBeNull();
  });

  it("shows no Vaxpipe row under another service's filter, even once GoWe has answered", async () => {
    history.replaceState(null, "", "/jobs?service=GenomeAssembly2");
    let runsServed = 0;
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () => {
        runsServed += 1;
        return HttpResponse.json({
          runs: [goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7")],
          hasMore: false,
        });
      }),
    );

    renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    await waitFor(() => {
      expect(runsServed).toBeGreaterThan(0);
    });
    await settleBackgroundWork();
    expect(screen.queryByText("3ft7")).toBeNull();
    expect(screen.getByText("Showing 1-1 of 1 jobs")).toBeInTheDocument();
  });

  it("lists no runs and says nothing when this deployment has no GoWe", async () => {
    let runsServed = 0;
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () => {
        runsServed += 1;
        return HttpResponse.json(
          {
            error:
              "The GoWe workflow service is not configured: set GOWE_API_URL on this server to its base URL.",
            code: "upstream",
          },
          { status: 503 },
        );
      }),
    );

    renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    await waitFor(() => {
      expect(runsServed).toBeGreaterThan(0);
    });
    await settleBackgroundWork();
    expect(screen.queryByText("Could not load Vaxpipe runs")).toBeNull();
    expect(screen.queryByText(/GOWE_API_URL/)).toBeNull();
  });

  it("still says so when GoWe is misconfigured, which the operator can fix", async () => {
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () =>
        HttpResponse.json(
          {
            error:
              "The GoWe workflow service is misconfigured: GOWE_API_URL must be an absolute http(s) URL, such as https://host/api/v1.",
            code: "upstream",
          },
          { status: 503 },
        ),
      ),
    );

    renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    expect(
      await screen.findByText("Could not load Vaxpipe runs"),
    ).toBeInTheDocument();
  });

  it("says the list is cut short when GoWe has more runs than were read", async () => {
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () =>
        HttpResponse.json({
          runs: [goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7")],
          hasMore: true,
        }),
      ),
    );

    renderBrowser();

    expect(
      await screen.findByText("Some Vaxpipe runs are not listed"),
    ).toBeInTheDocument();
    expect(await screen.findByText("3ft7")).toBeInTheDocument();
  });

  it("does not wait for GoWe to show the BV-BRC jobs", async () => {
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, async () => {
        await delay("infinite");
        return HttpResponse.json({ runs: [], hasMore: false });
      }),
    );

    renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    expect(screen.queryByText("Could not load Vaxpipe runs")).toBeNull();
  });
});

describe("JobsBrowser paging the jobs and the runs together", () => {
  // 30 jobs, newest first, an hour apart from 23:00 on the 2nd: job 25 is at 23:00 on the 1st.
  const rows = Array.from({ length: 30 }, (_, index) =>
    bvbrcJob(
      String(9000100 - index),
      new Date(Date.UTC(2026, 11, 2, 23 - index)).toISOString(),
      `job ${String(index + 1)}`,
    ),
  );
  // Between job 25 (23:00 on the 1st) and job 26 (22:00).
  const gapRun = goweRun("sub_gap", "COMPLETED", "2026-12-01T22:30:00Z", "gap run");
  // Between job 26 (22:00) and job 27 (21:00).
  const lateRun = goweRun("sub_late", "COMPLETED", "2026-12-01T21:30:00Z", "late run");

  function serveRows(
    runs: ReturnType<typeof goweRun>[],
    jobs: ReturnType<typeof bvbrcJob>[] = rows,
  ) {
    const requested: { offset: number; limit: number }[] = [];
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, async ({ request }) => {
        const body = (await request.json()) as { offset: number; limit: number };
        requested.push({ offset: body.offset, limit: body.limit });
        return HttpResponse.json({
          jobs: jobs.slice(body.offset, body.offset + body.limit),
          totalTasks: jobs.length,
        });
      }),
      http.get(runsUrl, runsAnswer(runs)),
    );
    return requested;
  }

  beforeEach(() => {
    history.replaceState(null, "", "/jobs?pageSize=25");
  });

  it("carries a page on from the runs before it, reading the jobs that say how many there were", async () => {
    const requested = serveRows([gapRun, lateRun]);
    renderBrowser();

    await waitFor(() => {
      expect(screen.getByText("Showing 1-25 of 32 jobs")).toBeInTheDocument();
    });
    expect(rowNames()).toEqual(rows.slice(0, 25).map((row) => row.parameters.output_file));

    await userEvent.click(screen.getByRole("button", { name: "Next page" }));

    await waitFor(() => {
      expect(rowNames()).toEqual([
        "gap run", "job 26", "late run", "job 27", "job 28", "job 29", "job 30",
      ]);
    });
    expect(screen.getByText("Showing 26-32 of 32 jobs")).toBeInTheDocument();
    // The page's own rows from 25 on, and one row before it for each run.
    expect(requested).toContainEqual({ offset: 23, limit: 27 });
  });

  it("keeps every page to the page size when the runs outnumber the jobs", async () => {
    const runs = Array.from({ length: 30 }, (_, index) =>
      goweRun(
        `sub_${String(index)}`,
        "COMPLETED",
        new Date(Date.UTC(2026, 11, 3, 23, 59 - index)).toISOString(),
        `run ${String(index + 1)}`,
      ),
    );
    serveRows(runs, rows.slice(0, 3));
    renderBrowser();

    await waitFor(() => {
      expect(screen.getByText("Showing 1-25 of 33 jobs")).toBeInTheDocument();
    });
    expect(rowNames()).toHaveLength(25);
    expect(screen.getByRole("button", { name: "2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "3" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "2" }));

    await waitFor(() => {
      expect(rowNames()).toEqual([
        "run 26", "run 27", "run 28", "run 29", "run 30", "job 1", "job 2", "job 3",
      ]);
    });
    expect(screen.getByText("Showing 26-33 of 33 jobs")).toBeInTheDocument();
  });

  it("places no run against another page's rows that stand in while a page loads", async () => {
    history.replaceState(null, "", "/jobs?pageSize=25&page=2");
    const topRun = goweRun("sub_top", "COMPLETED", "2026-12-03T00:00:00Z", "top run");
    let release: () => void = () => undefined;
    const pageOneGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, async ({ request }) => {
        const body = (await request.json()) as { offset: number; limit: number };
        if (body.offset === 0) await pageOneGate;
        return HttpResponse.json({
          jobs: rows.slice(body.offset, body.offset + body.limit),
          totalTasks: rows.length,
        });
      }),
      http.get(runsUrl, runsAnswer([topRun])),
    );
    renderBrowser();

    // The run is the first row of all, so this page starts at job 25.
    await waitFor(() => {
      expect(rowNames()).toEqual(["job 25", "job 26", "job 27", "job 28", "job 29", "job 30"]);
    });

    await userEvent.click(screen.getByRole("button", { name: "1" }));
    // Page two's rows stand in for page one, and the run sorts before all of them: placed against
    // them as a first page, it would flash here.
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(rowNames()).toContain("job 30");
    expect(screen.queryByText("top run")).toBeNull();

    release();
    expect(await screen.findByText("top run")).toBeInTheDocument();
    expect(screen.getByText("job 1")).toBeInTheDocument();
    expect(screen.queryByText("job 25")).toBeNull();
  });
});

describe("JobsBrowser reads", () => {
  it("still lists the runs, under the error, when the BV-BRC list fails", async () => {
    history.replaceState(null, "", "/jobs?service=Vaxpipe");
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json(
          { error: "The BV-BRC job service did not respond.", code: "upstream" },
          { status: 504 },
        ),
      ),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
    );
    renderBrowser();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not load jobs")).toBeInTheDocument();
    const row = await screen.findByRole("row", { name: /sub_run1/ });
    await userEvent.dblClick(row);
    expect(pushSpy).toHaveBeenCalledWith("/services/vaxpipe/runs/sub_run1");
  });

  it("reads the runs again on Refresh, which stop polling once none is going", async () => {
    let runsServed = 0;
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, () => {
        runsServed += 1;
        return HttpResponse.json({
          runs: [goweRun("sub_run1", "COMPLETED", "2026-12-02T10:00:00Z", "3ft7")],
          hasMore: false,
        });
      }),
    );
    renderBrowser();

    expect(await screen.findByText("3ft7")).toBeInTheDocument();
    const served = runsServed;
    await userEvent.click(screen.getByRole("button", { name: /^Updated/ }));

    await waitFor(() => {
      expect(runsServed).toBe(served + 1);
    });
  });

  it("reads the BV-BRC list at the slow rate when only a run is going", async () => {
    server.use(
      http.post(summaryUrl, summary({ completed: 1 })),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(
        runsUrl,
        runsAnswer([goweRun("sub_run1", "RUNNING", "2026-12-02T10:00:00Z", "3ft7")]),
      ),
    );
    const { queryClient } = renderBrowser();

    expect(await screen.findByText("3ft7")).toBeInTheDocument();
    // The run counts as running on the page, but BV-BRC has nothing going.
    expect(screen.getByRole("button", { name: "1 running" })).toBeInTheDocument();
    expect(nextRefetchInterval(queryClient, ["jobs-filtered"])).toBe(30_000);
  });

  it("reads the BV-BRC list at the fast rate while a BV-BRC job is going", async () => {
    server.use(
      http.post(summaryUrl, summary({ running: 1 })),
      http.post(listUrl, () =>
        HttpResponse.json({
          jobs: [bvbrcJob("9000001", "2026-12-02T08:00:00Z", "an assembly")],
          totalTasks: 1,
        }),
      ),
      http.get(runsUrl, runsAnswer([])),
    );
    const { queryClient } = renderBrowser();

    expect(await screen.findByText("an assembly")).toBeInTheDocument();
    await waitFor(() => {
      expect(nextRefetchInterval(queryClient, ["jobs-filtered"])).toBe(10_000);
    });
  });
});
