import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { vaxpipeRunKey } from "@/hooks/services/vaxpipe/use-vaxpipe-run";
import type { VaxpipeRunSnapshot } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { nextRefetchInterval } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import {
  manifestOf,
  serveManifest,
  serveResultFiles,
} from "../results/__tests__/results-test-data";
import { RunPageClient } from "../run-page-client";
import { formatClockTime } from "../run-page-utils";
import {
  cancelUrl,
  childId,
  completedSteps,
  deliveredSnapshot,
  failedSnapshot,
  runError,
  runId,
  runningSteps,
  runUrl,
  snapshot,
  stepNode,
  taskLog,
} from "./run-test-data";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return {
    queryClient,
    user: userEvent.setup(),
    ...render(<RunPageClient id={runId} />, { wrapper: Wrapper }),
  };
}

/** Answers the run read with each snapshot (or failure) in turn, repeating the last; counts reads. */
function serveRun(...answers: (VaxpipeRunSnapshot | Response)[]) {
  const counter = { calls: 0 };
  server.use(
    http.get(runUrl, () => {
      const answer = answers[Math.min(counter.calls, answers.length - 1)];
      counter.calls += 1;
      return answer instanceof Response ? answer : HttpResponse.json(answer);
    }),
  );
  return counter;
}

/** The row of the page title: the h1 and the run's state badge. */
function titleRow(): HTMLElement {
  return screen.getByRole("heading", { level: 1 }).parentElement ?? document.body;
}

function failure(status: number, error: string) {
  return HttpResponse.json({ error, code: "upstream" }, { status });
}

beforeEach(() => {
  // A delivered run reads its results; most tests here are about the page around them.
  serveManifest(manifestOf(["esm", "pmpnn"]));
  serveResultFiles();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RunPageClient — a running run", () => {
  it("shows the progress caption, the progressbar values and the running chips", async () => {
    serveRun(snapshot());
    renderPage();

    expect(
      await screen.findByText(
        "2 of 5 workflow steps finished · 1 running · 1 failed",
      ),
    ).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Workflow progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    expect(bar).toHaveAttribute("aria-valuenow", "2");

    const chips = screen.getByRole("list", { name: "Now running" });
    expect(within(chips).getByText("esm_sample")).toBeInTheDocument();
  });

  it("shows the sample as the title, the state badge and a back link to the runs list", async () => {
    serveRun(snapshot());
    renderPage();

    const title = await screen.findByRole("heading", {
      level: 1,
      name: "sample-a",
    });
    const titleRow = title.parentElement ?? document.body;
    expect(within(titleRow).getByText("Running")).toBeInTheDocument();
    expect(screen.getByText(runId)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Vaxpipe runs/ })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs",
    );
  });

  it("falls back to a generic title when the run has no sample", async () => {
    serveRun(snapshot({ sample: null }));
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Vaxpipe run" }),
    ).toBeInTheDocument();
  });

  it("lists the steps with their state as text and indents nested steps", async () => {
    serveRun(snapshot());
    renderPage();

    const list = await screen.findByRole("list", { name: "Workflow steps" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(6);
    const nested = rows.find((row) => within(row).queryByText("esm_energy"));
    expect(nested?.querySelector("[style]")?.getAttribute("style")).toContain(
      "--indent: 1rem",
    );
    expect(within(list).getAllByText("Waiting")).toHaveLength(2);
    expect(within(list).getByText("Failed")).toBeInTheDocument();
  });

  it("keeps the last state on screen through a failed poll and clears the alert once a poll succeeds", async () => {
    serveRun(
      snapshot(),
      failure(500, "GoWe answered 500: database is locked"),
      snapshot(),
    );
    const { queryClient, user } = renderPage();
    await screen.findByText(
      "2 of 5 workflow steps finished · 1 running · 1 failed",
    );
    const updatedAt =
      queryClient.getQueryState(vaxpipeRunKey(runId))?.dataUpdatedAt ?? 0;

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );

    const alert = await screen.findByText(/The last update failed/);
    expect(alert).toHaveTextContent(
      `The last update failed — showing the last known state from ${formatClockTime(updatedAt)}. Retrying automatically.`,
    );
    expect(
      screen.getByText("GoWe answered 500: database is locked"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 of 5 workflow steps finished · 1 running · 1 failed"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(
        screen.queryByText(/The last update failed/),
      ).toBeNull();
    });
    expect(
      screen.getByText("2 of 5 workflow steps finished · 1 running · 1 failed"),
    ).toBeInTheDocument();
  });

  it("ticks the elapsed time while the run is going", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-02T10:01:05Z"));
    serveRun(snapshot());
    renderPage();

    expect(await screen.findByText("1m 5s")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(await screen.findByText("1m 7s")).toBeInTheDocument();
  });
});

describe("RunPageClient — a finished run", () => {
  it.each([
    ["three slashes", "ws:///e2e@bvbrc/home/Vaxpipe/sample-a"],
    ["two slashes", "ws://e2e@bvbrc/home/Vaxpipe/sample-a"],
  ])(
    "stops polling once COMPLETED and links the output folder (%s)",
    async (_label, outputDestination) => {
      const counter = serveRun(deliveredSnapshot({ outputDestination }));
      const { queryClient } = renderPage();

      const link = await screen.findByRole("link", {
        name: "Open output folder",
      });
      expect(link).toHaveAttribute(
        "href",
        buildFolderHref("/e2e@bvbrc/home/Vaxpipe/sample-a"),
      );
      expect(screen.getByText(/Finished — no longer updating/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();

      await settleBackgroundWork();
      expect(counter.calls).toBe(1);
      expect(nextRefetchInterval(queryClient, vaxpipeRunKey(runId))).toBe(false);
    },
  );

  it.each([
    ["another scheme", "file:///e2e@bvbrc/home/Vaxpipe/sample-a"],
    ["a .. segment", "ws:///e2e@bvbrc/home/../other@bvbrc/home"],
  ])(
    "shows no output folder link for a destination that is not a plain ws:// path (%s)",
    async (_label, outputDestination) => {
      serveRun(deliveredSnapshot({ outputDestination }));
      renderPage();

      expect(
        await screen.findByText(/Finished — no longer updating/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Open output folder" }),
      ).not.toBeInTheDocument();
    },
  );

  it("folds the progress and steps into a closed Workflow steps section once results are ready", async () => {
    serveRun(deliveredSnapshot());
    const { user } = renderPage();

    const trigger = await screen.findByRole("button", {
      name: /Workflow steps/,
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("5 of 5 steps · 7m");
    // Folded, the section keeps its place in the page's heading outline.
    expect(
      screen.getByRole("heading", { level: 2, name: /Workflow steps/ }),
    ).toContainElement(trigger);
    expect(screen.queryByRole("list", { name: "Workflow steps" })).toBeNull();

    await user.click(trigger);
    expect(
      screen.getByRole("list", { name: "Workflow steps" }),
    ).toBeInTheDocument();
  });

  it("shows one Refresh in the status line and one in the alert of a manifest with problems", async () => {
    serveManifest(
      manifestOf([], {
        problems: ["The submission reports no `outputs` at all."],
      }),
    );
    serveRun(deliveredSnapshot());
    renderPage();

    const title = await screen.findByText(
      "Completed, but GoWe reported no usable result files",
    );
    const alert = title.closest<HTMLElement>('[role="alert"]');
    const statusLine = screen.getByText(
      /Finished — no longer updating/,
    ).parentElement;
    expect(alert).not.toBeNull();
    expect(statusLine).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(2);
    for (const region of [alert, statusLine]) {
      expect(
        within(region ?? document.body).getAllByRole("button", {
          name: "Refresh",
        }),
      ).toHaveLength(1);
    }
  });

  it("says results are still uploading and reads the run again every 20 s while GoWe delivers them", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-02T10:08:00Z"));
    const counter = serveRun(
      deliveredSnapshot({ outputState: "uploading" }),
      deliveredSnapshot({ outputState: "delivered" }),
    );
    renderPage();

    expect(
      await screen.findByText(
        "Run finished — uploading results to your workspace…",
      ),
    ).toBeInTheDocument();
    // One message, in the results alert: neither the header nor the status line repeats it.
    expect(screen.getAllByText(/uploading/i)).toHaveLength(1);
    expect(
      screen
        .getByText("Run finished — uploading results to your workspace…")
        .closest('[role="status"]'),
    ).not.toBeNull();
    expect(screen.queryByText("Uploading results to the workspace…")).toBeNull();
    expect(screen.queryByText("Finished — uploading results…")).toBeNull();
    expect(screen.queryByRole("link", { name: "Open output folder" })).toBeNull();
    expect(screen.queryByText(/no longer updating/)).toBeNull();
    expect(counter.calls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_000);
    });
    await settleBackgroundWork();
    expect(counter.calls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await vi.waitFor(() => {
      expect(counter.calls).toBe(2);
    });
    // The second read says delivered: the page moves on and polling stops.
    expect(
      await screen.findByRole("link", { name: "Open output folder" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Finished — no longer updating/)).toBeInTheDocument();
  });

  it("warns when the upload to the workspace failed", async () => {
    serveRun(deliveredSnapshot({ outputState: "upload_failed" }));
    renderPage();

    expect(
      await screen.findByText(/could not be copied to the workspace/),
    ).toBeInTheDocument();
    // The header offers no link; the failure panel below is the one place that does.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Results could not be delivered");
    expect(
      screen.getAllByRole("link", { name: "Open output folder" }),
    ).toHaveLength(1);
    expect(
      within(alert).getByRole("link", { name: "Open output folder" }),
    ).toBeInTheDocument();
  });

  it("links the output folder of a COMPLETED run that reports no delivery state", async () => {
    serveRun(
      deliveredSnapshot({
        outputState: null,
        completedAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    );
    renderPage();

    expect(
      await screen.findByRole("link", { name: "Open output folder" }),
    ).toBeInTheDocument();
  });

  it("does not claim an upload for a COMPLETED run that reports no delivery state", async () => {
    serveRun(
      deliveredSnapshot({
        outputState: null,
        completedAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    );
    renderPage();

    // The results alert says the files may still be arriving, once, and does
    // not claim an upload; the status line leaves it to the alert.
    expect(
      (
        await screen.findByText(
          "Run finished — results may still be arriving in your workspace…",
        )
      ).closest('[role="status"]'),
    ).not.toBeNull();
    expect(screen.getAllByText(/may still be arriving/i)).toHaveLength(1);
    expect(
      screen.queryByText("Finished — results may still be arriving…"),
    ).toBeNull();
    expect(screen.queryByText(/uploading/i)).toBeNull();
  });

  it("stops saying the results are uploading once the delivery window has passed", async () => {
    serveRun(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
      }),
    );
    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Results are taking longer than expected to upload",
    );
    expect(screen.getByText(/Finished — no longer updating/)).toBeInTheDocument();
    // One Refresh, in the alert: the status line leaves it to the alert.
    const refreshes = screen.getAllByRole("button", { name: "Refresh" });
    expect(refreshes).toHaveLength(1);
    expect(within(alert).getByRole("button", { name: "Refresh" })).toBe(
      refreshes[0],
    );
    expect(screen.queryByText("Uploading results to the workspace…")).toBeNull();
    expect(screen.queryByText("Finished — uploading results…")).toBeNull();
    expect(
      screen.getAllByRole("link", { name: "Open output folder" }),
    ).toHaveLength(1);
  });

  it("shows a slow delivery everywhere at once when the first read after the window comes long after the page mounted", async () => {
    // The page mounts at 10:01 while the run is going, so its clock is not
    // ticking; the next read (the tab was hidden, or GoWe was down) comes at
    // 13:00 and is the first to say COMPLETED, still uploading since 10:07.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:01:00Z"));
    const counter = serveRun(
      snapshot(),
      deliveredSnapshot({ outputState: "uploading" }),
      failure(502, "GoWe answered 502: bad gateway"),
    );
    const { queryClient, user } = renderPage();
    await screen.findByRole("button", { name: "Cancel run" });

    vi.setSystemTime(new Date("2026-12-02T13:00:00Z"));
    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Results are taking longer than expected to upload",
    );
    // The page's status line agrees with the section, and polling has stopped.
    expect(
      await screen.findByText(/Finished — no longer updating/),
    ).toBeInTheDocument();
    expect(nextRefetchInterval(queryClient, vaxpipeRunKey(runId))).toBe(false);
    // The header leaves the folder link to the slow-delivery alert.
    const folderLinks = screen.getAllByRole("link", {
      name: "Open output folder",
    });
    expect(folderLinks).toHaveLength(1);
    expect(within(alert).getByRole("link", { name: "Open output folder" })).toBe(
      folderLinks[0],
    );
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1);

    // A manual Refresh that fails does not promise an automatic retry: nothing polls.
    await user.click(within(alert).getByRole("button", { name: "Refresh" }));
    expect(
      await screen.findByText(/The last update failed/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Retrying automatically/)).toBeNull();
    expect(counter.calls).toBe(3);
  });

  it("shows the results of a delivered run beside the folded workflow steps", async () => {
    serveRun(deliveredSnapshot());
    renderPage();

    expect(
      await screen.findByRole("table", { name: "Consensus substitutions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Workflow steps/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("reads no results for a run that is still going", async () => {
    const manifests = serveManifest();
    serveRun(snapshot());
    renderPage();

    await screen.findByRole("list", { name: "Workflow steps" });
    await settleBackgroundWork();
    expect(manifests.calls).toBe(0);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows GoWe's failure text when the delivery failed, with no results", async () => {
    serveRun(
      snapshot(
        {
          state: "FAILED",
          normalizedState: "FAILED",
          completedAt: "2026-12-02T10:07:00Z",
          outputState: "upload_failed",
          error: runError({
            code: "OUTPUT_STAGING_FAILED",
            message: "ws upload failed: quota exceeded",
          }),
        },
        completedSteps(),
      ),
    );
    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Results could not be delivered");
    // GoWe's text is in the delivery alert itself, not only in the failed-steps panel.
    expect(
      within(alert).getByText("ws upload failed: quota exceeded"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it.each([
    ["Completed", deliveredSnapshot()],
    ["Failed", failedSnapshot()],
    [
      "Cancelled",
      snapshot({
        state: "CANCELLED",
        normalizedState: "CANCELLED",
        completedAt: "2026-12-02T10:03:00Z",
      }),
    ],
  ])("offers no Cancel for a run whose badge says %s", async (label, answer) => {
    serveRun(answer);
    renderPage();

    await screen.findByText(/Finished — no longer updating/);
    const titleRow =
      screen.getByRole("heading", { level: 1 }).parentElement ?? document.body;
    expect(within(titleRow).getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel run$/ })).toBeNull();
  });
});

describe("RunPageClient — announcing the state", () => {
  /** The always-mounted live region that carries only the state label. */
  function stateAnnouncement(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[role="status"].sr-only');
  }

  it("announces a transition in one persistent status region and stays quiet through polls that change nothing", async () => {
    serveRun(snapshot(), snapshot(), deliveredSnapshot());
    const { queryClient } = renderPage();
    await screen.findByRole("heading", { level: 1, name: "sample-a" });

    const region = stateAnnouncement();
    expect(region).toHaveTextContent(/^Running$/);
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => {
      changes.push(...records);
    });
    observer.observe(region as HTMLElement, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
    });

    // A poll that shows the same state: the same region, and nothing written to it.
    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await settleBackgroundWork();
    expect(stateAnnouncement()).toBe(region);
    expect(region).toHaveTextContent(/^Running$/);
    expect([...changes, ...observer.takeRecords()]).toHaveLength(0);

    // The state changes: the same region now says so.
    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await waitFor(() => {
      expect(region).toHaveTextContent(/^Completed$/);
    });
    expect(stateAnnouncement()).toBe(region);
    observer.disconnect();
  });

  it("says a state GoWe sent that the page does not know as GoWe sent it", async () => {
    serveRun(snapshot({ state: "PAUSED", normalizedState: null }));
    renderPage();
    await screen.findByRole("heading", { level: 1, name: "sample-a" });

    expect(stateAnnouncement()).toHaveTextContent(/^PAUSED$/);
  });
});

describe("RunPageClient — failures", () => {
  it("titles the failed-steps and run-error panels with h2 headings, like Workflow steps", async () => {
    serveRun(failedSnapshot());
    const first = renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    expect(
      within(panel).getByRole("heading", { level: 2, name: "Failed steps" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Workflow steps" }),
    ).toBeInTheDocument();
    first.unmount();

    // A run error with no failed leaf: the panel is titled "Run error".
    serveRun(
      snapshot(
        {
          state: "FAILED",
          normalizedState: "FAILED",
          completedAt: "2026-12-02T10:05:00Z",
          error: runError({ code: "SCHEDULER_ERROR", stepId: null, exitCode: null, stderr: null }),
        },
        [stepNode("prepare", "COMPLETED")],
      ),
    );
    renderPage();
    const errorPanel = await screen.findByRole("region", { name: "Run error" });
    expect(
      within(errorPanel).getByRole("heading", { level: 2, name: "Run error" }),
    ).toBeInTheDocument();
  });

  it("shows the run error and stderr, and one row per failed leaf", async () => {
    serveRun(failedSnapshot());
    renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    expect(
      within(panel).getByText("step esm_energy failed with exit code 1"),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText("Traceback: rosetta crashed"),
    ).toBeInTheDocument();
    expect(within(panel).getAllByRole("button", { name: /Log/ })).toHaveLength(1);
  });

  it("makes the run error's stderr a named tab stop, so a long one can be scrolled by keyboard", async () => {
    serveRun(failedSnapshot());
    renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    const stderr = within(panel).getByRole("group", {
      name: "Run error stderr (scrollable)",
    });
    expect(stderr).toHaveTextContent("Traceback: rosetta crashed");
    expect(stderr).toHaveAttribute("tabindex", "0");
  });

  it("reads a failed step's log from the child submission that owns it", async () => {
    serveRun(failedSnapshot());
    const requested: string[] = [];
    server.use(
      http.get("/api/vaxpipe/submissions/:sub/tasks/:task/logs", ({ request }) => {
        requested.push(new URL(request.url).pathname);
        return HttpResponse.json(taskLog());
      }),
    );
    const { user } = renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    await user.click(within(panel).getByRole("button", { name: /Log/ }));

    expect(
      await within(panel).findByText("Segmentation fault in relax"),
    ).toBeInTheDocument();
    expect(requested).toEqual([
      `/api/vaxpipe/submissions/${childId}/tasks/task_child_energy/logs`,
    ]);
    expect(within(panel).getByText("Exit code 1")).toBeInTheDocument();
    expect(within(panel).getByText("scoring 20 designs")).toBeInTheDocument();
    // Each stream is a named tab stop, so a long log can be scrolled by keyboard.
    for (const [name, text] of [
      ["stderr (scrollable)", "Segmentation fault in relax"],
      ["stdout (scrollable)", "scoring 20 designs"],
    ]) {
      const stream = within(panel).getByRole("group", { name });
      expect(stream).toHaveTextContent(text);
      expect(stream).toHaveAttribute("tabindex", "0");
    }
    expect(
      within(panel).getByText("(output truncated to the last 200 KB)"),
    ).toBeInTheDocument();
  });

  it("tells failed leaves with the same step id in different sub-workflow branches apart", async () => {
    const steps = [
      stepNode("prepare", "FAILED"),
      stepNode("esm_branch", "FAILED", { isLeaf: false, logTaskId: null }),
      stepNode("rosetta_relax", "FAILED", {
        key: `esm_branch/${childId}/rosetta_relax`,
        depth: 1,
        ownerSubmissionId: childId,
        logTaskId: "task_esm_relax",
      }),
      stepNode("pmpnn_branch", "FAILED", { isLeaf: false, logTaskId: null }),
      stepNode("rosetta_relax", "FAILED", {
        key: "pmpnn_branch/sub_other/rosetta_relax",
        depth: 1,
        ownerSubmissionId: "sub_other",
        logTaskId: "task_pmpnn_relax",
      }),
    ];
    serveRun(failedSnapshot(steps));
    renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    const names = within(panel)
      .getAllByRole("button", { name: /^Log/ })
      .map((button) => button.textContent);
    expect(names).toEqual([
      "Log of prepare",
      "Log of rosetta_relax in esm_branch",
      "Log of rosetta_relax in pmpnn_branch",
    ]);
    expect(
      within(panel).getByRole("button", {
        name: "Log of rosetta_relax in esm_branch",
      }),
    ).toBeInTheDocument();
    expect(within(panel).getByText("in esm_branch")).toBeVisible();
    expect(within(panel).getByText("in pmpnn_branch")).toBeVisible();
    // A top-level failed step has no branch to name.
    expect(within(panel).queryByText(/^in prepare/)).toBeNull();
  });

  it("shows the log read's real error with a Retry", async () => {
    serveRun(failedSnapshot());
    server.use(
      http.get("/api/vaxpipe/submissions/:sub/tasks/:task/logs", () =>
        failure(502, "GoWe answered 502 for the task logs"),
      ),
    );
    const { user } = renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    await user.click(within(panel).getByRole("button", { name: /Log/ }));

    expect(
      await within(panel).findByText("GoWe answered 502 for the task logs"),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Retry" }),
    ).toBeInTheDocument();
  });

  it("explains a failed step that has no task to read a log from", async () => {
    const steps = [
      stepNode("prepare", "COMPLETED"),
      stepNode("relax", "FAILED", { taskCount: 0, logTaskId: null }),
    ];
    serveRun(failedSnapshot(steps));
    const { user } = renderPage();

    const panel = await screen.findByRole("region", { name: "Failed steps" });
    await user.click(within(panel).getByRole("button", { name: /Log/ }));

    expect(
      within(panel).getByText("No task recorded for this step"),
    ).toBeVisible();
  });

  it("shows Run not found with a way back and no Retry for a 404", async () => {
    const counter = serveRun(failure(404, "GoWe reported: submission not found"));
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Run not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("GoWe reported: submission not found"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Vaxpipe runs" }),
    ).toHaveAttribute("href", "/services/vaxpipe/runs");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    await settleBackgroundWork();
    expect(counter.calls).toBe(1);
  });

  it("shows GoWe's own words under its own title, with a Retry, when the run is refused (403)", async () => {
    const counter = serveRun(
      HttpResponse.json(
        { error: "GoWe refused: this submission belongs to another user", code: "forbidden" },
        { status: 403 },
      ),
      snapshot(),
    );
    const { user } = renderPage();

    expect(
      await screen.findByRole("heading", { name: "You can't open this run" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("GoWe refused: this submission belongs to another user"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Run not found" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Back to Vaxpipe runs" }),
    ).toBeInTheDocument();
    // Polling stops on a 403 ...
    await settleBackgroundWork();
    expect(counter.calls).toBe(1);

    // ... but a gateway's 403 can pass, and Retry asks again without a reload.
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText(
        "2 of 5 workflow steps finished · 1 running · 1 failed",
      ),
    ).toBeInTheDocument();
    expect(counter.calls).toBe(2);
  });

  it("reads a malformed id (400) as Run not found too, with the route's message and no Retry", async () => {
    const counter = serveRun(
      HttpResponse.json(
        { error: "Invalid submission id", code: "validation" },
        { status: 400 },
      ),
    );
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Run not found" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Invalid submission id")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Could not load this run" }),
    ).toBeNull();
    await settleBackgroundWork();
    expect(counter.calls).toBe(1);
  });

  it("shows the real error and a Retry when the first read fails", async () => {
    serveRun(failure(504, "GoWe did not respond within 30 s."), snapshot());
    const { user } = renderPage();

    expect(
      await screen.findByText("GoWe did not respond within 30 s."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText(
        "2 of 5 workflow steps finished · 1 running · 1 failed",
      ),
    ).toBeInTheDocument();
  });
});

describe("RunPageClient — cancel", () => {
  it("cancels after confirmation and shows CANCELLED on the next read", async () => {
    let cancelled = false;
    const posts: string[] = [];
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          cancelled
            ? snapshot({
                state: "CANCELLED",
                normalizedState: "CANCELLED",
                completedAt: "2026-12-02T10:03:00Z",
              })
            : snapshot(),
        ),
      ),
      http.post(cancelUrl, ({ request }) => {
        posts.push(new URL(request.url).pathname);
        cancelled = true;
        return HttpResponse.json({
          id: runId,
          state: "CANCELLED",
          stepsCancelled: 2,
          tasksCancelled: 1,
        });
      }),
    );
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Cancel this run? Running steps stop and cannot be resumed.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));

    await waitFor(() => {
      expect(within(titleRow()).getByText("Cancelled")).toBeInTheDocument();
    });
    expect(posts).toEqual([cancelUrl]);
    expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
    // The Cancel button is gone: focus moves to the page title rather than the page.
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    });
  });

  it("reads the run once, not twice, after GoWe accepts the cancel", async () => {
    let cancelled = false;
    let reads = 0;
    server.use(
      http.get(runUrl, () => {
        reads += 1;
        return HttpResponse.json(
          cancelled
            ? snapshot({
                state: "CANCELLED",
                normalizedState: "CANCELLED",
                completedAt: "2026-12-02T10:03:00Z",
              })
            : snapshot(),
        );
      }),
      http.post(cancelUrl, () => {
        cancelled = true;
        return HttpResponse.json({
          id: runId,
          state: "CANCELLED",
          stepsCancelled: 2,
          tasksCancelled: 1,
        });
      }),
    );
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));
    await waitFor(() => {
      expect(within(titleRow()).getByText("Cancelled")).toBeInTheDocument();
    });
    // A late second read, or one that cancelled the first, would show by now.
    await settleBackgroundWork();

    // The first read, and the one the hook's invalidation starts: no more.
    expect(reads).toBe(2);
  });

  it("keeps focus on Cancel run while the next read still says the run is going", async () => {
    server.use(
      http.get(runUrl, () => HttpResponse.json(snapshot())),
      http.post(cancelUrl, () =>
        HttpResponse.json({
          id: runId,
          state: "CANCELLED",
          stepsCancelled: 2,
          tasksCancelled: 1,
        }),
      ),
    );
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    // GoWe has not shown CANCELLED yet, so the button is still there and still the focus.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Cancel run" })).toHaveFocus();
    });
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });

  it("puts focus on the title when a poll shows the run stopped while the cancel dialog is still open", async () => {
    const counter = serveRun(
      snapshot(),
      snapshot({
        state: "CANCELLED",
        normalizedState: "CANCELLED",
        completedAt: "2026-12-02T10:03:00Z",
      }),
    );
    const { queryClient, user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    await screen.findByRole("alertdialog");

    // A poll lands before the viewer confirms: the dialog and its button go,
    // and no cancel request ever answered.
    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );

    await waitFor(() => {
      expect(within(titleRow()).getByText("Cancelled")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(counter.calls).toBe(2);
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    });
  });

  it("leaves focus where the viewer put it after Keep running when the run later stops", async () => {
    serveRun(snapshot(), deliveredSnapshot());
    const { queryClient, user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Keep running" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    const backLink = screen.getByRole("link", { name: /Vaxpipe runs/ });
    act(() => {
      backLink.focus();
    });

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await screen.findByText(/Finished — no longer updating/);

    expect(backLink).toHaveFocus();
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });

  it("does not pull focus to the title when the run ends after Keep running, even with nothing focused", async () => {
    serveRun(snapshot(), deliveredSnapshot());
    const { queryClient, user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Keep running" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    // A click on plain text: nothing is focused any more.
    await user.click(screen.getByText(runId));
    expect(document.body).toHaveFocus();

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await screen.findByText(/Finished — no longer updating/);

    expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it("forgets the dismissed cancel, but a cancel opened again is engaged again", async () => {
    serveRun(snapshot(), snapshot(), deliveredSnapshot());
    const { queryClient, user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Keep running",
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    // Opened again and left open when the run ends.
    await user.click(screen.getByRole("button", { name: "Cancel run" }));
    await screen.findByRole("alertdialog");

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await screen.findByText(/Finished — no longer updating/);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    });
  });

  it("moves focus to the title without scrolling the page back up to it", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    serveRun(
      snapshot(),
      snapshot({
        state: "CANCELLED",
        normalizedState: "CANCELLED",
        completedAt: "2026-12-02T10:03:00Z",
      }),
    );
    const { queryClient, user } = renderPage();
    await user.click(await screen.findByRole("button", { name: "Cancel run" }));
    await screen.findByRole("alertdialog");

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );

    const title = screen.getByRole("heading", { level: 1, hidden: true });
    await waitFor(() => {
      expect(title).toHaveFocus();
    });
    const onTitle = focus.mock.contexts.flatMap((context, index) =>
      context === title ? [focus.mock.calls[index]] : [],
    );
    expect(onTitle).toEqual([[{ preventScroll: true }]]);
    focus.mockRestore();
  });

  it("does not move focus to the title when a run finishes without a cancel from this page", async () => {
    const counter = serveRun(snapshot(), deliveredSnapshot());
    const { queryClient } = renderPage();
    await screen.findByRole("button", { name: "Cancel run" });

    await act(() =>
      queryClient.refetchQueries({ queryKey: vaxpipeRunKey(runId) }),
    );
    await screen.findByText(/Finished — no longer updating/);

    expect(counter.calls).toBe(2);
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });
});

describe("RunPageClient — a cancelled run's progress", () => {
  /** `prepare` done, everything else skipped: how a stopped run reads, so every step is "finished". */
  function cancelledSnapshot() {
    return snapshot(
      {
        state: "CANCELLED",
        normalizedState: "CANCELLED",
        completedAt: "2026-12-02T10:03:00Z",
      },
      [
        stepNode("prepare", "COMPLETED"),
        stepNode("esm_sample", "SKIPPED"),
        stepNode("esm_energy", "SKIPPED"),
        stepNode("collect", "SKIPPED"),
        stepNode("report", "SKIPPED"),
      ],
    );
  }

  it("says where the run stopped and does not read 100%", async () => {
    serveRun(cancelledSnapshot());
    renderPage();

    expect(
      await screen.findByText("Stopped at 1 of 5 workflow steps · 4 skipped"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/steps finished/)).toBeNull();
    const bar = screen.getByRole("progressbar", { name: "Workflow progress" });
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAttribute(
      "aria-valuetext",
      "Stopped at 1 of 5 workflow steps · 4 skipped",
    );
  });

  it("keeps the finished wording for a run that is going or failed", async () => {
    serveRun(failedSnapshot());
    renderPage();

    expect(
      await screen.findByText(/workflow steps finished · 0 running · 1 failed/),
    ).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Workflow progress" });
    expect(bar).not.toHaveAttribute("aria-valuetext");
    expect(screen.queryByText(/Stopped at/)).toBeNull();
  });
});

describe("RunPageClient — steps list shapes", () => {
  it("renders a sub-workflow step with no rows beneath it as a plain row", async () => {
    const steps = [
      stepNode("prepare", "COMPLETED"),
      // A child shown elsewhere: not a leaf, but nothing to expand.
      stepNode("shared_branch", "COMPLETED", { isLeaf: false }),
      stepNode("collect", "RUNNING"),
    ];
    serveRun(snapshot({}, steps));
    renderPage();

    const list = await screen.findByRole("list", { name: "Workflow steps" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).queryByRole("button")).toBeNull();
  });

  it("reads a step's duration as the Jobs page does, in the list and in the failed-steps panel", async () => {
    const steps = [
      stepNode("prepare", "COMPLETED", { wallSeconds: 120 }),
      stepNode("collect", "COMPLETED", { wallSeconds: 3_600 }),
      stepNode("esm_energy", "FAILED", { wallSeconds: 59.9 }),
    ];
    serveRun(failedSnapshot(steps));
    renderPage();

    const list = await screen.findByRole("list", { name: "Workflow steps" });
    expect(within(list).getByText("2m")).toBeInTheDocument();
    expect(within(list).getByText("1h")).toBeInTheDocument();
    expect(within(list).getByText("1m")).toBeInTheDocument();
    const panel = await screen.findByRole("region", { name: "Failed steps" });
    expect(within(panel).getByText("1m")).toBeInTheDocument();
  });

  it("collapses a sub-workflow with nothing running or failed, and expands it on request", async () => {
    const steps = runningSteps().map((node) =>
      node.depth === 1 ? { ...node, state: "COMPLETED" as const } : node,
    );
    serveRun(snapshot({}, steps));
    const { user } = renderPage();

    const list = await screen.findByRole("list", { name: "Workflow steps" });
    expect(within(list).queryByText("esm_sample")).toBeNull();
    const toggle = within(list).getByRole("button", { name: /esm_branch/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(list).getByText("esm_sample")).toBeInTheDocument();
  });

  it("shows a waiting caption and no progress values before any step is known", async () => {
    serveRun(snapshot({ state: "PENDING", normalizedState: "PENDING" }, []));
    renderPage();

    expect(
      await screen.findByText("Waiting for the workflow to start…"),
    ).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Workflow progress" });
    expect(bar).not.toHaveAttribute("aria-valuenow");
  });
});
