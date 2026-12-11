import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import {
  createQueryClientWrapper,
  nextRefetchInterval,
} from "@/test-helpers/react";
import { vaxpipeRunsKey } from "@/hooks/services/vaxpipe/use-vaxpipe-runs";
import type { JobListItem } from "@/types/workspace";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    isAuthenticated: true,
    isSessionUnverified: false,
    user: { username: "test-user" },
    status: "authed",
    signOut: vi.fn(),
  },
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => mockAuth,
}));

import { JobStatusPill } from "../job-status-pill";

function renderPill() {
  return render(<JobStatusPill />, { wrapper: createQueryClientWrapper() });
}

function renderPillWithClient() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, ...render(<JobStatusPill />, { wrapper: Wrapper }) };
}

const outageMessage =
  "The BV-BRC job service did not respond: connection timed out after 10 s.";

function mockSummaryOutage() {
  server.use(
    http.post("/api/services/app-service/jobs/task-summary", () =>
      HttpResponse.json(
        { error: outageMessage, code: "upstream_timeout" },
        { status: 504 },
      ),
    ),
  );
}

function mockSummary(taskSummary: Record<string, number>) {
  server.use(
    http.post("/api/services/app-service/jobs/task-summary", () =>
      HttpResponse.json({ summary: taskSummary }),
    ),
  );
}

function mockJobsList(jobs: Partial<JobListItem>[]) {
  server.use(
    http.post("/api/services/app-service/jobs/enumerate-tasks-filtered", () =>
      HttpResponse.json({ jobs, totalTasks: jobs.length }),
    ),
  );
}

interface FixtureRun {
  id: string;
  state: string;
  sample: string | null;
  workflowName: string;
  createdAt: string | null;
  completedAt: string | null;
}

function mockVaxpipeRuns(runs: FixtureRun[], hasMore = false) {
  server.use(
    http.get("/api/vaxpipe/submissions", () =>
      HttpResponse.json({ runs, hasMore }),
    ),
  );
}

function setAuth(authed: boolean) {
  Object.assign(mockAuth, {
    isAuthenticated: authed,
    status: authed ? "authed" : "guest",
  });
}

describe("JobStatusPill", () => {
  beforeEach(() => {
    setAuth(true);
    mockAuth.isSessionUnverified = false;
    mockSummary({});
    mockJobsList([]);
    mockVaxpipeRuns([]);
  });

  it("renders nothing when unauthenticated", async () => {
    setAuth(false);
    mockSummary({ completed: 3 });
    const { container } = renderPill();
    // Nothing at all, not even the loading pill, at once and after the summary would have landed.
    expect(container).toBeEmptyDOMElement();
    await settleBackgroundWork();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when displayable count is zero (no completed/running/queued jobs)", async () => {
    mockSummary({});
    const { container } = renderPill();
    // The loading pill also has no button, so wait until it is gone before asserting.
    await waitFor(() => {
      expect(
        screen.queryByRole("status", { name: "Loading job status" }),
      ).toBeNull();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when only cancelled jobs exist", async () => {
    mockSummary({ cancelled: 3 });
    const { container } = renderPill();
    await waitFor(() => {
      expect(
        screen.queryByRole("status", { name: "Loading job status" }),
      ).toBeNull();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a failed group summing failed and error, last in the accessible name", async () => {
    mockSummary({ completed: 4, failed: 2, error: 1, cancelled: 3 });
    renderPill();
    const pill = await screen.findByRole("button", {
      name: /view job status/i,
    });
    expect(pill).toHaveAccessibleName("0 queued, 0 running, 4 completed, 3 failed, view job status");
    expect(within(pill).getByText("3")).toBeInTheDocument();
  });

  it("shows the pill for a user whose only jobs failed", async () => {
    mockSummary({ failed: 2 });
    renderPill();
    const pill = await screen.findByRole("button", {
      name: /view job status/i,
    });
    expect(pill).toHaveAccessibleName("0 queued, 0 running, 2 failed, view job status");
  });

  // axe's label-content-name-mismatch holds an aria-label to the bare visible counts ("0 0 2"), which cannot name the groups.
  it("names the pill from its content, not an aria-label", async () => {
    mockSummary({ completed: 2 });
    renderPill();
    const pill = await screen.findByRole("button", { name: /view job status/i });
    expect(pill).not.toHaveAttribute("aria-label");
  });

  it.each([
    ["renders running count aggregating running and in-progress statuses", { running: 2, "in-progress": 1 }, "0 queued, 3 running, view job status"],
    ["renders queued count aggregating queued and pending statuses", { queued: 1, pending: 2 }, "3 queued, 0 running, view job status"],
    ["counts an init job as queued", { init: 1 }, "1 queued, 0 running, view job status"],
  ])("%s", async (_name, summary, accessibleName) => {
    mockSummary(summary);
    mockJobsList([]);
    renderPill();
    // The name carries each group's label, so a status counted under the wrong group fails.
    expect(
      await screen.findByRole("button", { name: /view job status/i }),
    ).toHaveAccessibleName(accessibleName);
  });

  it("renders multiple status groups without index-based keys causing stale order", async () => {
    mockSummary({ completed: 4, running: 2, queued: 1 });
    mockJobsList([]);
    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });
    const counts = screen.getAllByText(/^\d+$/);
    expect(counts.map((el) => el.textContent)).toEqual(["1", "2", "4"]);
  });

  it("always shows running and queued counts, even when they are zero", async () => {
    mockSummary({ completed: 245 });
    mockJobsList([]);
    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });
    const counts = screen.getAllByText(/^\d+$/);
    expect(counts.map((el) => el.textContent)).toEqual(["0", "0", "245"]);
  });

  it("hides the completed count when there are no completed jobs", async () => {
    mockSummary({ running: 1, cancelled: 2 });
    mockJobsList([]);
    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });
    const counts = screen.getAllByText(/^\d+$/);
    expect(counts.map((el) => el.textContent)).toEqual(["0", "1"]);
  });

  it("spins the running icon's ring while jobs are running", async () => {
    mockSummary({ running: 1 });
    mockJobsList([]);
    renderPill();
    const pill = await screen.findByRole("button", {
      name: /view job status/i,
    });
    expect(pill.querySelector(".lucide-circle-play-spinner")).not.toBeNull();
  });

  it("shows a still circle-play icon when nothing is running", async () => {
    mockSummary({ completed: 1 });
    mockJobsList([]);
    renderPill();
    const pill = await screen.findByRole("button", {
      name: /view job status/i,
    });
    expect(pill.querySelector(".lucide-circle-play")).not.toBeNull();
    expect(pill.querySelector(".animate-spin")).toBeNull();
  });

  it("shows loading state while jobs list is fetching", async () => {
    mockSummary({ completed: 1 });
    server.use(
      http.post(
        "/api/services/app-service/jobs/enumerate-tasks-filtered",
        // Held for good: the list never answers, so "Loading…" is the only state on screen.
        async () => {
          await delay("infinite");
          return HttpResponse.json({ jobs: [], totalTasks: 0 });
        },
      ),
    );

    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole("button", { name: /view job status/i }),
    );
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
  });

  it("shows job list with service name and no job time when loaded", async () => {
    mockSummary({ running: 1 });
    const job: Partial<JobListItem> = {
      id: "job-001",
      app: "GenomeAssembly2",
      status: "running",
      elapsed_time: 90,
      submit_time: "2026-01-01T00:00:00Z",
      owner: "test",
      parameters: {},
    };
    mockJobsList([job]);

    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole("button", { name: /view job status/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("Genome Assembly")).toBeInTheDocument();
    });
    // The row is the service name alone: no run time ("1m 30s") inside it or beside it.
    expect(screen.getByText("Genome Assembly").parentElement).toHaveTextContent(
      /^Genome Assembly$/,
    );
  });

  it.each(["completed", "failed"] as const)(
    "links a %s job's name to its workspace result",
    async (status) => {
      mockSummary({ completed: 1 });
      mockJobsList([
        {
          id: "job-002",
          app: "Homology",
          status,
          submit_time: "2026-01-01T00:00:00Z",
          owner: "test",
          output_path: "/test@bvbrc/home/Results",
          output_file: "my blast",
          parameters: {},
        },
      ]);

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );

      const link = await screen.findByRole("link", { name: /my blast/ });
      expect(link).toHaveTextContent("BLAST · my blast");
      expect(link).toHaveAttribute(
        "href",
        "/workspace/test@bvbrc/home/Results/my%20blast",
      );
    },
  );

  it.each(["pending", "queued", "running", "in-progress"] as const)(
    "does not link a %s job's name, whose result does not exist yet",
    async (status) => {
      mockSummary({ running: 1 });
      mockJobsList([
        {
          id: "job-004",
          app: "Homology",
          status,
          submit_time: "2026-01-01T00:00:00Z",
          owner: "test",
          output_path: "/test@bvbrc/home/Results",
          output_file: "my blast",
          parameters: {},
        },
      ]);

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );

      expect(await screen.findByText(/my blast/)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /my blast/ })).toBeNull();
    },
  );

  it("shows the service name as plain text when the job has no output location", async () => {
    mockSummary({ completed: 1 });
    mockJobsList([
      {
        id: "job-003",
        app: "Homology",
        status: "completed",
        submit_time: "2026-01-01T00:00:00Z",
        owner: "test",
        parameters: {},
      },
    ]);

    renderPill();
    await userEvent.click(
      await screen.findByRole("button", { name: /view job status/i }),
    );

    expect(await screen.findByText("BLAST")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /blast/i })).toBeNull();
  });

  it("shows 'No recent jobs' when jobs list resolves empty", async () => {
    mockSummary({ completed: 1 });
    mockJobsList([]);

    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole("button", { name: /view job status/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("No recent jobs")).toBeInTheDocument();
    });
  });

  it("popover has an accessible 'My Jobs' title", async () => {
    mockSummary({ completed: 1 });
    mockJobsList([]);

    renderPill();
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
    });

    await userEvent.click(
      screen.getByRole("button", { name: /view job status/i }),
    );
    expect(
      await screen.findByRole("dialog", { name: "My Jobs" }),
    ).toBeInTheDocument();
  });

  describe("when the summary fails", () => {
    it("shows an unavailable pill instead of vanishing, with the reason and a Retry", async () => {
      mockSummaryOutage();
      renderPill();

      const pill = await screen.findByRole("button", {
        name: "Job status unavailable",
      });
      expect(pill).toHaveAttribute(
        "title",
        `Job status unavailable: ${outageMessage}`,
      );

      await userEvent.click(pill);
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        `Job status unavailable: ${outageMessage}`,
      );
      expect(screen.getByRole("link", { name: /view all/i })).toHaveAttribute(
        "href",
        "/jobs",
      );

      let releaseRetry: () => void = () => undefined;
      server.use(
        http.post("/api/services/app-service/jobs/task-summary", async () => {
          await new Promise<void>((resolve) => {
            releaseRetry = resolve;
          });
          return HttpResponse.json({ summary: { running: 2 } });
        }),
      );
      await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(
        await within(alert).findByRole("button", { name: "Retrying…" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Job status unavailable" }),
      ).toBeInTheDocument();
      expect(alert).toHaveTextContent(outageMessage);

      act(() => {
        releaseRetry();
      });

      expect(
        await screen.findByRole("button", { name: /view job status/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Job status unavailable" }),
      ).toBeNull();
    });

    it("keeps the last counts and notes the failed refresh in the popover", async () => {
      mockSummary({ running: 2 });
      const { queryClient } = renderPillWithClient();
      const pill = await screen.findByRole("button", {
        name: /view job status/i,
      });

      mockSummaryOutage();
      await act(() =>
        queryClient.refetchQueries({ queryKey: ["jobs-summary"] }),
      );

      expect(within(pill).getByText("2")).toBeInTheDocument();
      await userEvent.click(pill);
      expect(
        await screen.findByText(
          `Could not refresh job status: ${outageMessage} The counts are from the last update.`,
        ),
      ).toBeInTheDocument();
    });
  });

  it("fetches once and does not poll while the session is unverified", async () => {
    mockAuth.isSessionUnverified = true;
    let summaryCalls = 0;
    server.use(
      http.post("/api/services/app-service/jobs/task-summary", () => {
        summaryCalls += 1;
        return HttpResponse.json({ summary: { running: 1 } });
      }),
    );

    mockJobsList([]);
    const { queryClient } = renderPillWithClient();
    await userEvent.click(
      await screen.findByRole("button", { name: /view job status/i }),
    );
    await waitFor(() => {
      expect(
        queryClient
          .getQueryCache()
          .find({ queryKey: ["jobs-filtered"], exact: false })?.state.status,
      ).toBe("success");
    });

    expect(summaryCalls).toBe(1);
    expect(nextRefetchInterval(queryClient, ["jobs-summary", "tasks", false])).toBe(false);
    expect(nextRefetchInterval(queryClient, ["jobs-filtered"])).toBe(false);
  });

  it("polls running jobs at the fast rate once the session is verified", async () => {
    mockSummary({ running: 1 });
    const { queryClient } = renderPillWithClient();
    await screen.findByRole("button", { name: /view job status/i });

    expect(nextRefetchInterval(queryClient, ["jobs-summary", "tasks", false])).toBe(3_000);
  });

  it("holds its place with a loading pill while the first summary is pending", async () => {
    server.use(
      http.post("/api/services/app-service/jobs/task-summary", async () => {
        await delay("infinite");
        return HttpResponse.json({ summary: {} });
      }),
    );

    renderPill();

    expect(
      await screen.findByRole("status", { name: "Loading job status" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the unavailable pill and its open popover up while a back-off poll is in flight", async () => {
    let releasePoll: (response: Response) => void = () => undefined;
    let holding = false;
    server.use(
      http.post("/api/services/app-service/jobs/task-summary", () => {
        if (!holding) {
          return HttpResponse.json(
            { error: outageMessage, code: "upstream_timeout" },
            { status: 504 },
          );
        }
        return new Promise<Response>((resolve) => {
          releasePoll = resolve;
        });
      }),
    );

    const { queryClient } = renderPillWithClient();
    await userEvent.click(
      await screen.findByRole("button", { name: "Job status unavailable" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(outageMessage);

    holding = true;
    act(() => {
      void queryClient.refetchQueries({ queryKey: ["jobs-summary"] });
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryState(["jobs-summary", "tasks", false])?.fetchStatus,
      ).toBe("fetching");
    });

    expect(
      screen.getByRole("button", { name: "Job status unavailable" }),
    ).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(outageMessage);
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled();
    expect(screen.queryByRole("status", { name: "Loading job status" })).toBeNull();

    act(() => {
      releasePoll(
        HttpResponse.json({ summary: { running: 1 } }),
      );
    });
    expect(
      await screen.findByRole("button", { name: /view job status/i }),
    ).toBeInTheDocument();
  });

  describe("request trims", () => {
    const flushMacrotask = () => act(settleBackgroundWork);

    function trackRequests() {
      const seen = { summary: 0, taskSummary: 0, list: 0 };
      server.use(
        http.post("/api/services/app-service/jobs/summary", () => {
          seen.summary += 1;
          return HttpResponse.json({ taskSummary: { completed: 1 }, appSummary: {} });
        }),
        http.post("/api/services/app-service/jobs/task-summary", () => {
          seen.taskSummary += 1;
          return HttpResponse.json({ summary: { completed: 1 } });
        }),
        http.post("/api/services/app-service/jobs/enumerate-tasks-filtered", () => {
          seen.list += 1;
          return HttpResponse.json({ jobs: [], totalTasks: 0 });
        }),
      );
      return seen;
    }

    it("reads counts from task-summary, not summary, and no recent jobs while closed", async () => {
      const seen = trackRequests();
      renderPill();
      await screen.findByRole("button", { name: /view job status/i });
      await flushMacrotask();
      expect(seen.taskSummary).toBe(1);
      expect(seen.summary).toBe(0);
      expect(seen.list).toBe(0);
    });

    it("requests recent jobs when the popover opens", async () => {
      const seen = trackRequests();
      renderPill();
      const trigger = await screen.findByRole("button", {
        name: /view job status/i,
      });
      await flushMacrotask();
      expect(seen.list).toBe(0);
      // fireEvent.click sends no pointerenter, so this is the open path alone.
      fireEvent.click(trigger);
      await waitFor(() => {
        expect(seen.list).toBe(1);
      });
    });

    it.each(["hover", "focus"] as const)(
      "warms recent jobs when the trigger is %s-ed",
      async (gesture) => {
        const seen = trackRequests();
        renderPill();
        const trigger = await screen.findByRole("button", {
          name: /view job status/i,
        });
        await flushMacrotask();
        expect(seen.list).toBe(0);
        if (gesture === "hover") await userEvent.hover(trigger);
        else act(() => { trigger.focus(); });
        await waitFor(() => {
          expect(seen.list).toBe(1);
        });
        expect(screen.queryByText("No recent jobs")).toBeNull();
      },
    );
  });

  describe("Vaxpipe runs", () => {
    function fixtureRun(overrides: Partial<FixtureRun>): FixtureRun {
      return {
        id: "sub_a",
        state: "COMPLETED",
        sample: "t045",
        workflowName: "vaxpipe",
        createdAt: "2026-12-02T10:00:00Z",
        completedAt: "2026-12-02T11:00:00Z",
        ...overrides,
      };
    }

    const goweDown = "The GoWe workflow service did not respond: connection timed out after 10 s.";

    function mockRunsOutage() {
      server.use(
        http.get("/api/vaxpipe/submissions", () =>
          HttpResponse.json(
            { error: goweDown, code: "upstream_timeout" },
            { status: 504 },
          ),
        ),
      );
    }

    it("counts the runs with the jobs, by status", async () => {
      mockSummary({ completed: 2, failed: 1 });
      mockVaxpipeRuns([
        fixtureRun({ id: "sub_done" }),
        fixtureRun({ id: "sub_bad", state: "FAILED" }),
        fixtureRun({ id: "sub_go", state: "RUNNING", completedAt: null }),
        fixtureRun({ id: "sub_wait", state: "PENDING", completedAt: null }),
        fixtureRun({ id: "sub_stop", state: "CANCELLED" }),
      ]);

      renderPill();

      expect(
        await screen.findByRole("button", {
          name: "1 queued, 1 running, 3 completed, 2 failed, view job status",
        }),
      ).toBeInTheDocument();
    });

    it("shows the pill for a user whose only jobs are runs", async () => {
      mockVaxpipeRuns([fixtureRun({})]);

      renderPill();

      expect(
        await screen.findByRole("button", {
          name: "0 queued, 0 running, 1 completed, view job status",
        }),
      ).toBeInTheDocument();
    });

    it("does not count a cancelled run, as it does not count a cancelled job", async () => {
      mockVaxpipeRuns([fixtureRun({ state: "CANCELLED" })]);

      renderPill();
      await settleBackgroundWork();

      expect(
        screen.queryByRole("button", { name: /view job status/i }),
      ).toBeNull();
    });

    it("lists the runs among the newest jobs, each run linked to its own page", async () => {
      mockSummary({ completed: 2 });
      mockJobsList([
        {
          id: "job-new",
          app: "Homology",
          status: "completed",
          submit_time: "2026-12-03T09:00:00Z",
          owner: "test",
          output_path: "/test@bvbrc/home/Results",
          output_file: "newest blast",
          parameters: {},
        },
        {
          id: "job-old",
          app: "Homology",
          status: "completed",
          submit_time: "2026-12-01T09:00:00Z",
          owner: "test",
          output_path: "/test@bvbrc/home/Results",
          output_file: "oldest blast",
          parameters: {},
        },
      ]);
      mockVaxpipeRuns([
        fixtureRun({
          id: "sub_live",
          state: "RUNNING",
          sample: "3ft7",
          createdAt: "2026-12-02T09:00:00Z",
          completedAt: null,
        }),
      ]);

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );

      const run = await screen.findByRole("link", { name: /3ft7/ });
      expect(run).toHaveTextContent("Vaxpipe · 3ft7");
      // A run's page shows it at any stage, so a running one is linked too.
      expect(run).toHaveAttribute("href", "/services/vaxpipe/runs/sub_live");
      const names = screen
        .getAllByRole("link")
        .map((link) => link.textContent)
        .filter((text) => text.includes(" · "));
      expect(names).toEqual([
        "BLAST · newest blast",
        "Vaxpipe · 3ft7",
        "BLAST · oldest blast",
      ]);
    });

    it("lists a run when the account has no BV-BRC job", async () => {
      mockVaxpipeRuns([fixtureRun({})]);

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );

      expect(
        await screen.findByRole("link", { name: /t045/ }),
      ).toHaveAttribute("href", "/services/vaxpipe/runs/sub_a");
      expect(screen.queryByText("No recent jobs")).toBeNull();
    });

    it("keeps the jobs and says the runs are missing when GoWe does not answer", async () => {
      mockSummary({ completed: 2 });
      mockRunsOutage();

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", {
          name: "0 queued, 0 running, 2 completed, view job status",
        }),
      );

      expect(
        await screen.findByText(
          `Could not load Vaxpipe runs: ${goweDown} They are not counted here.`,
        ),
      ).toBeInTheDocument();

      server.use(
        http.get("/api/vaxpipe/submissions", () =>
          HttpResponse.json({ runs: [fixtureRun({ state: "RUNNING" })], hasMore: false }),
        ),
      );
      await userEvent.click(screen.getByRole("button", { name: "Retry" }));

      expect(
        await screen.findByRole("button", {
          name: "0 queued, 1 running, 2 completed, view job status",
        }),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Could not load Vaxpipe runs/)).toBeNull();
    });

    it("stays up to say the runs could not be read when there is nothing else to count", async () => {
      mockRunsOutage();

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", {
          name: "0 queued, 0 running, view job status",
        }),
      );

      expect(
        await screen.findByText(
          `Could not load Vaxpipe runs: ${goweDown} They are not counted here.`,
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(screen.getByText("No recent jobs")).toBeInTheDocument();
      expect(screen.queryByText("Loading…")).toBeNull();
    });

    it("shows the runs that loaded and says the job status is unavailable when the BV-BRC summary fails", async () => {
      mockSummaryOutage();
      mockVaxpipeRuns([
        fixtureRun({ id: "sub_live", state: "RUNNING", sample: "3ft7", completedAt: null }),
      ]);
      let listReads = 0;
      server.use(
        http.post("/api/services/app-service/jobs/enumerate-tasks-filtered", () => {
          listReads += 1;
          return HttpResponse.json({ jobs: [], totalTasks: 0 });
        }),
      );

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", {
          name: "0 queued, 1 running, view job status",
        }),
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(`Job status unavailable: ${outageMessage}`);
      expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(
        await screen.findByRole("link", { name: /3ft7/ }),
      ).toHaveAttribute("href", "/services/vaxpipe/runs/sub_live");
      await settleBackgroundWork();
      // The job service did not answer its counts; its list is not read on top.
      expect(listReads).toBe(0);
    });

    it("says nothing when this deployment has no GoWe", async () => {
      mockSummary({ completed: 2 });
      server.use(
        http.get("/api/vaxpipe/submissions", () =>
          HttpResponse.json(
            {
              error:
                "The GoWe workflow service is not configured: set GOWE_API_URL on this server to its base URL.",
              code: "upstream",
            },
            { status: 503 },
          ),
        ),
      );

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );
      await settleBackgroundWork();

      expect(screen.queryByText(/Vaxpipe runs/)).toBeNull();
    });

    it("says when only the newest runs are counted", async () => {
      mockSummary({ completed: 2 });
      mockVaxpipeRuns([fixtureRun({})], true);

      renderPill();
      await userEvent.click(
        await screen.findByRole("button", { name: /view job status/i }),
      );

      expect(
        await screen.findByText("Only your newest Vaxpipe runs are counted."),
      ).toBeInTheDocument();
    });

    it("reads the runs once and does not poll them while the session is unverified", async () => {
      mockAuth.isSessionUnverified = true;
      mockSummary({ completed: 1 });
      let runsCalls = 0;
      server.use(
        http.get("/api/vaxpipe/submissions", () => {
          runsCalls += 1;
          return HttpResponse.json({
            runs: [fixtureRun({ state: "RUNNING", completedAt: null })],
            hasMore: false,
          });
        }),
      );

      const { queryClient } = renderPillWithClient();
      await screen.findByRole("button", { name: /1 running/i });
      await settleBackgroundWork();

      expect(runsCalls).toBe(1);
      expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(false);
      // Returning to the tab does not read the runs again either.
      await act(async () => {
        window.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
        await settleBackgroundWork();
      });
      expect(runsCalls).toBe(1);
    });

    it("does not read the jobs list at the fast rate for a run that is going", async () => {
      mockSummary({ completed: 1 });
      mockVaxpipeRuns([fixtureRun({ state: "RUNNING", completedAt: null })]);

      const { queryClient } = renderPillWithClient();
      await userEvent.click(
        await screen.findByRole("button", { name: /1 running/i }),
      );
      await waitFor(() => {
        expect(
          queryClient
            .getQueryCache()
            .find({ queryKey: ["jobs-filtered"], exact: false })?.state.status,
        ).toBe("success");
      });

      // The runs list polls itself; the job service's list has nothing new to fetch for a run.
      expect(nextRefetchInterval(queryClient, ["jobs-filtered"])).toBe(30_000);
    });
  });
});
