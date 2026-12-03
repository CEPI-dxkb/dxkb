import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { server } from "@/test-helpers/msw-server";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { JobsBrowser } from "../jobs-browser";

const pushSpy = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async () => ({
  ...(await (await import("@/test-helpers/history-navigation")).historyNavigationMock({
    pathname: "/jobs",
  })),
  useRouter: () => ({ push: pushSpy }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

stubResizableGeometry(800);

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
    .map((row) => within(row).getAllByRole("cell")[3]?.textContent ?? "");
}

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
    expect(screen.getByText("Showing 1–3 of 3 jobs")).toBeInTheDocument();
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

    await waitFor(() => {
      expect(screen.getByText(/^running:/)).toHaveTextContent("running: 2");
    });
    expect(screen.getByText(/^failed:/)).toHaveTextContent("failed: 1");
    expect(
      screen.getByRole("combobox", { name: "Filter by service" }),
    ).toHaveTextContent("Vaxpipe (2)");
    await waitFor(() => {
      expect(rowNames()).toEqual(["3ft7", "6xyz"]);
    });
    expect(requested[0]).toMatchObject({ app: "Vaxpipe" });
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
    expect(screen.getByText("Showing 1–2 of 2 jobs")).toBeInTheDocument();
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

  it("cancels a selected run with KILL, through GoWe and not the BV-BRC kill", async () => {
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
    await userEvent.click(await screen.findByRole("button", { name: "KILL" }));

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

  it("offers no Rerun for a run, and the details link to the run page instead of BV-BRC output", async () => {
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
    expect(screen.queryByRole("button", { name: "RERUN" })).toBeNull();
    expect(screen.getByRole("button", { name: "VIEW" })).toBeInTheDocument();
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
    expect(screen.getByText("Showing 1–1 of 1 jobs")).toBeInTheDocument();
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

describe("JobsBrowser placing runs between server pages", () => {
  // 32 jobs, newest first, an hour apart from 23:00 on the 2nd: a page of 25 ends at 23:00 on the
  // 1st and the next page starts an hour before.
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

  function serveRows(options: { holdNextRow?: boolean } = {}) {
    const requested: { offset: number; limit: number }[] = [];
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, async ({ request }) => {
        const body = (await request.json()) as { offset: number; limit: number };
        requested.push({ offset: body.offset, limit: body.limit });
        if (options.holdNextRow && body.limit === 1) await delay("infinite");
        return HttpResponse.json({
          jobs: rows.slice(body.offset, body.offset + body.limit),
          totalTasks: rows.length,
        });
      }),
      http.get(runsUrl, runsAnswer([gapRun, lateRun])),
    );
    return requested;
  }

  beforeEach(() => {
    history.replaceState(null, "", "/jobs?pageSize=25");
  });

  it("shows a run that falls between two pages on the first, and the next run on the second", async () => {
    const requested = serveRows();
    renderBrowser();

    expect(await screen.findByText("gap run")).toBeInTheDocument();
    expect(screen.getByText("job 25")).toBeInTheDocument();
    expect(screen.queryByText("late run")).toBeNull();
    // 25 jobs and the run between them and the next page.
    expect(screen.getByText("Showing 1–26 of 32 jobs")).toBeInTheDocument();
    // The row after the page is read on its own: one row, from where the next page starts.
    expect(requested).toContainEqual({ offset: 25, limit: 1 });

    await userEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(await screen.findByText("late run")).toBeInTheDocument();
    expect(screen.queryByText("gap run")).toBeNull();
    expect(screen.getByText("job 26")).toBeInTheDocument();
    // 25 jobs and one run came first, so this page's six rows are 27 to 32.
    expect(screen.getByText("Showing 27–32 of 32 jobs")).toBeInTheDocument();
  });

  it("says so, and shows the run once Retry reads the next row, when that read fails", async () => {
    let nextRowUp = false;
    server.use(
      http.post(summaryUrl, summary()),
      http.post(listUrl, async ({ request }) => {
        const body = (await request.json()) as { offset: number; limit: number };
        if (body.limit === 1 && !nextRowUp) {
          return HttpResponse.json(
            { error: "The BV-BRC job service did not respond.", code: "upstream" },
            { status: 504 },
          );
        }
        return HttpResponse.json({
          jobs: rows.slice(body.offset, body.offset + body.limit),
          totalTasks: rows.length,
        });
      }),
      http.get(runsUrl, runsAnswer([gapRun])),
    );
    renderBrowser();

    expect(
      await screen.findByText("Could not place Vaxpipe runs"),
    ).toBeInTheDocument();
    expect(screen.getByText("job 25")).toBeInTheDocument();
    expect(screen.queryByText("gap run")).toBeNull();

    nextRowUp = true;
    const alert = screen.getByText("Could not place Vaxpipe runs").closest("[role=status]");
    await userEvent.click(
      within(alert as HTMLElement).getByRole("button", { name: "Retry" }),
    );

    expect(await screen.findByText("gap run")).toBeInTheDocument();
    expect(screen.queryByText("Could not place Vaxpipe runs")).toBeNull();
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

    expect(await screen.findByText("job 30")).toBeInTheDocument();
    expect(screen.queryByText("top run")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Page 1" }));
    // Page two's rows stand in for page one, and the newest run sorts before all of them: placed
    // against them as a first page, it would flash here.
    await act(async () => {
      await settleBackgroundWork();
    });
    expect(screen.getByText("job 30")).toBeInTheDocument();
    expect(screen.queryByText("top run")).toBeNull();

    release();
    expect(await screen.findByText("top run")).toBeInTheDocument();
    expect(screen.getByText("job 1")).toBeInTheDocument();
  });

  it("holds the run back until the next page's first row answers", async () => {
    serveRows({ holdNextRow: true });
    renderBrowser();

    expect(await screen.findByText("job 25")).toBeInTheDocument();
    await act(async () => {
      await delay(50);
    });
    expect(screen.queryByText("gap run")).toBeNull();
    expect(screen.queryByText("late run")).toBeNull();
  });
});
