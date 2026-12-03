import type { Page } from "@playwright/test";

import { applyBackendMocks, expect, test } from "../../mocks/backends";
import type { JsonOverride } from "../../mocks/backends";
import {
  authSessionOverrides,
  emptyBackendFallbackOverrides,
  jobsOverrides,
  outagePassthroughOverrides,
  signInDuringOutage,
  vaxpipeCancelOverrides,
  vaxpipeCancelledSnapshot,
  vaxpipeCompletedSnapshot,
  vaxpipeProgressedSnapshot,
  vaxpipeResultsOverrides,
  vaxpipeRunIds,
  vaxpipeRunReadOverride,
  vaxpipeRunSnapshot,
  vaxpipeRunsListOverride,
  vaxpipeTaskLogOverride,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { JobsListPage, VaxpipeRunPage, VaxpipeRunsPage } from "../../pages";

// The run monitoring pages: a run's page polls GoWe through the app's
// /api/vaxpipe routes and a list links to each run. Both are client-rendered
// from those routes, so every answer here is a browser-side override
// (e2e/fixtures/overrides/vaxpipe.ts) built from the loopback's fixture runs.
// Polls are driven with `page.clock`, not by waiting out the 10 s interval.

/** A fixed "now" near the fixture run's creation, so elapsed times are stable. */
const clockStart = new Date("2026-12-02T08:07:00Z");

const runningCaption = "2 of 4 workflow steps finished · 1 running · 0 failed";
const progressedCaption =
  "3 of 4 workflow steps finished · 1 running · 0 failed";
const cancelledCaption = "Stopped at 2 of 4 workflow steps · 2 skipped";

async function mockBackends(
  page: Page,
  vaxpipeOverrides: JsonOverride[],
): Promise<void> {
  await applyBackendMocks(page, {
    overrides: [
      ...vaxpipeOverrides,
      ...authSessionOverrides,
      ...workspaceOverrides,
      ...jobsOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
}

test.describe("vaxpipe run page", () => {
  test("a running run shows its progress, follows each poll, and stops polling once completed", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.running;
    const running = vaxpipeRunSnapshot(runId);
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [
        running,
        vaxpipeProgressedSnapshot(running),
        vaxpipeCompletedSnapshot(running),
      ]),
      // COMPLETED and delivered, the page reads the run's results too.
      ...vaxpipeResultsOverrides(runId),
    ]);
    await page.clock.install({ time: clockStart });
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_running");

    // The first read: state, "X of Y" caption, running chips and the steps.
    await expect(run.stateBadge("sample_running", "Running")).toBeVisible();
    await expect(run.caption(runningCaption)).toBeVisible();
    await expect(run.progressBar).toHaveAttribute("aria-valuenow", "2");
    await expect(run.progressBar).toHaveAttribute("aria-valuemax", "4");
    await expect(run.nowRunning.getByRole("listitem")).toHaveText([
      "esm_energy",
    ]);
    await expect(run.steps.getByRole("listitem")).toHaveCount(5);
    await expect(run.cancelButton).toBeVisible();
    expect(run.runReads).toHaveLength(1);

    // A poll later the run is a step further on and still going.
    await run.advancePoll();
    await expect(run.caption(progressedCaption)).toBeVisible();
    await expect(run.nowRunning.getByRole("listitem")).toHaveText([
      "collect_results",
    ]);
    await expect(run.stateBadge("sample_running", "Running")).toBeVisible();
    expect(run.runReads).toHaveLength(2);

    // The next poll finds it COMPLETED.
    await run.advancePoll();
    await expect(run.stateBadge("sample_running", "Completed")).toBeVisible();
    await expect(run.finishedNotice).toBeVisible();
    await expect(run.refreshButton).toBeVisible();
    await expect(run.cancelButton).toHaveCount(0);
    expect(run.runReads).toHaveLength(3);

    // And that was the last read: two more intervals send nothing.
    await run.expectNoPollAfter();
    await run.expectNoPollAfter();
    expect(run.runReads).toHaveLength(3);
  });

  test("a failed run lists its failed step, and the step's log is read from the child submission", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.failed;
    // The failed leaf lives in a sub-workflow: its task is the child's, and
    // GoWe answers 404 for it under the run's own id.
    const childId = "sub_e2e_failed_child";
    const taskId = "task_e2e_failed_relax";
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [vaxpipeRunSnapshot(runId)]),
      vaxpipeTaskLogOverride(childId, taskId),
    ]);
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_failed");

    await expect(run.stateBadge("sample_failed", "Failed")).toBeVisible();
    await expect(run.finishedNotice).toBeVisible();
    await expect(run.cancelButton).toHaveCount(0);
    await expect(run.failedSteps).toContainText(
      "task task_e2e_failed_relax exited with code 1",
    );
    await expect(run.failedSteps.getByRole("listitem")).toHaveCount(1);
    await expect(run.failedStep("pmpnn_relax")).toBeVisible();

    const logRead = page.waitForRequest((request) =>
      new URL(request.url()).pathname.endsWith("/logs"),
    );
    await run.logToggle("pmpnn_relax").click();

    expect(new URL((await logRead).url()).pathname).toBe(
      `/api/vaxpipe/submissions/${childId}/tasks/${taskId}/logs`,
    );
    const step = run.failedStep("pmpnn_relax");
    await expect(step.getByText("Exit code 1", { exact: true })).toBeVisible();
    await expect(
      step.getByText(/ERROR: Cannot open file relaxed\/3ft7_relaxed\.pdb/),
    ).toBeVisible();
    await expect(
      step.getByText("protocols.relax: starting FastRelax"),
    ).toBeVisible();
  });

  test("a failed poll keeps the last state with a Retry note, and the next poll clears it", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.running;
    const running = vaxpipeRunSnapshot(runId);
    await mockBackends(page, [
      vaxpipeRunReadOverride(runId, [
        running,
        { status: 502, error: "GoWe answered 502: bad gateway" },
        vaxpipeProgressedSnapshot(running),
      ]),
    ]);
    await page.clock.install({ time: clockStart });
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_running");
    await expect(run.caption(runningCaption)).toBeVisible();

    await run.advancePoll();

    // The poll failed: its real reason and a Retry appear, and the last known
    // state stays where it was.
    await expect(run.staleNotice).toBeVisible();
    await expect(run.staleNotice).toContainText("Retrying automatically.");
    await expect(run.staleNotice).toContainText(
      "GoWe answered 502: bad gateway",
    );
    await expect(run.staleNoticeRetry).toBeVisible();
    await expect(run.caption(runningCaption)).toBeVisible();
    await expect(run.stateBadge("sample_running", "Running")).toBeVisible();

    // No click: the run is read again on its own after a failure (the page
    // slows its polling by 10 s per failed poll in a row, so 20 s).
    await run.advancePoll(20_000);

    await expect(run.staleNotice).toHaveCount(0);
    await expect(run.caption(progressedCaption)).toBeVisible();
    expect(run.runReads).toHaveLength(3);
  });

  test("cancelling after confirmation sends the cancel and shows the run as Cancelled", async ({
    page,
  }) => {
    const runId = vaxpipeRunIds.running;
    await mockBackends(
      page,
      vaxpipeCancelOverrides(
        runId,
        vaxpipeRunSnapshot(runId),
        vaxpipeCancelledSnapshot(),
      ),
    );
    const run = new VaxpipeRunPage(page, runId);
    await run.goto("sample_running");
    await expect(run.stateBadge("sample_running", "Running")).toBeVisible();

    await run.cancelButton.click();
    await expect(run.cancelDialog).toContainText(
      "Cancel this run? Running steps stop and cannot be resumed.",
    );
    const cancelRequest = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname ===
          `/api/vaxpipe/submissions/${runId}/cancel`,
    );
    await run.cancelDialog.getByRole("button", { name: "Cancel run" }).click();
    await cancelRequest;

    await expect(run.stateBadge("sample_running", "Cancelled")).toBeVisible();
    await expect(run.cancelDialog).toHaveCount(0);
    await expect(run.cancelButton).toHaveCount(0);
    await expect(run.finishedNotice).toBeVisible();
    // The Cancel button is gone, so focus moves to the page title rather than
    // falling to the page.
    await expect(run.heading("sample_running")).toBeFocused();
    // A stopped run says where it stopped, not "4 of 4 finished" (100%).
    await expect(run.caption(cancelledCaption)).toBeVisible();
    await expect(run.progressBar).toHaveAttribute("aria-valuenow", "2");
    await expect(run.progressBar).toHaveAttribute("aria-valuemax", "4");
  });
});

test.describe("vaxpipe runs list", () => {
  test("lists the runs newest first, and a row links to its run page", async ({
    page,
  }) => {
    await mockBackends(page, [
      vaxpipeRunsListOverride,
      vaxpipeRunReadOverride(vaxpipeRunIds.running, [
        vaxpipeRunSnapshot(vaxpipeRunIds.running),
      ]),
    ]);
    const runs = new VaxpipeRunsPage(page);
    await runs.goto();

    await expect(runs.sampleLinks).toHaveText([
      "sample_submitted",
      "sample_running",
      "sample_delivering",
      "sample",
      "sample_nulloutputs",
      "sample_upload_failed",
      "sample_failed",
      "sample_cancelled",
    ]);
    // Runs of one sample share a name, so each link's name carries its run id.
    await expect(runs.sampleLink("sample_running")).toHaveAccessibleName(
      `sample_running (${vaxpipeRunIds.running.slice(0, 12)})`,
    );
    await expect(runs.row("sample_running")).toContainText("Running");
    await expect(runs.row("sample_failed")).toContainText("Failed");
    await expect(runs.row("sample_cancelled")).toContainText("Cancelled");
    // Another user's run and a non-Vaxpipe workflow are not the user's runs.
    await expect(runs.sampleLink("someone_elses_sample")).toHaveCount(0);

    await runs.sampleLink("sample_running").click();

    await expect(page).toHaveURL(
      new RegExp(`/services/vaxpipe/runs/${vaxpipeRunIds.running}$`),
    );
    const run = new VaxpipeRunPage(page, vaxpipeRunIds.running);
    await expect(run.heading("sample_running")).toBeVisible();
    await expect(run.caption(runningCaption)).toBeVisible();
  });
});

test.describe("vaxpipe runs on the Jobs page", () => {
  test("lists the user's runs among the jobs, and a row opens the run's page", async ({
    page,
  }) => {
    await mockBackends(page, [
      vaxpipeRunsListOverride,
      vaxpipeRunReadOverride(vaxpipeRunIds.running, [
        vaxpipeRunSnapshot(vaxpipeRunIds.running),
      ]),
    ]);
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");

    const runRow = jobs.rowById(vaxpipeRunIds.running);
    await expect(runRow).toBeVisible();
    await expect(runRow).toContainText("Vaxpipe");
    await expect(runRow).toContainText("Running");
    await expect(runRow).toContainText("sample_running");
    // Another user's run and a non-Vaxpipe workflow are not the user's runs.
    await expect(page.getByText("someone_elses_sample")).toHaveCount(0);
    await expect(jobs.rowById("job-002")).toBeVisible();

    // The row's View button, the same action as Enter or a double-click on it.
    await runRow.click();
    await page.getByRole("button", { name: "VIEW", exact: true }).click();

    await expect(page).toHaveURL(
      new RegExp(`/services/vaxpipe/runs/${vaxpipeRunIds.running}$`),
    );
    const run = new VaxpipeRunPage(page, vaxpipeRunIds.running);
    await expect(run.heading("sample_running")).toBeVisible();
  });

  test("counts the runs in the header job pill and lists them in its popover", async ({
    page,
  }) => {
    await mockBackends(page, [
      vaxpipeRunsListOverride,
      vaxpipeRunReadOverride(vaxpipeRunIds.running, [
        vaxpipeRunSnapshot(vaxpipeRunIds.running),
      ]),
    ]);
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");

    const pill = page.getByRole("button", { name: /view job status/i });
    // The BV-BRC mock has 1 running and 1 completed job; the run list adds 2 running, 3 completed
    // and 2 failed runs. Its cancelled run is not counted, as a cancelled job is not.
    await expect(pill).toHaveAccessibleName(
      "0 queued, 3 running, 4 completed, 2 failed, view job status",
    );
    await pill.click();

    const popover = page.getByRole("dialog", { name: "My Jobs" });
    await popover.getByRole("link", { name: /sample_running/ }).click();

    await expect(page).toHaveURL(
      new RegExp(`/services/vaxpipe/runs/${vaxpipeRunIds.running}$`),
    );
  });

  test("keeps the jobs and says the runs are missing when GoWe does not answer", async ({
    page,
  }) => {
    await mockBackends(page, [
      {
        url: /\/api\/vaxpipe\/submissions(?:\?|$)/,
        method: "GET",
        status: 504,
        body: {
          error: "GoWe did not respond within 30 s.",
          code: "upstream_timeout",
        },
      },
    ]);
    const jobs = new JobsListPage(page);
    await jobs.goto();

    await jobs.waitForJob("job-001");
    await expect(page.getByText("Could not load Vaxpipe runs")).toBeVisible();
    await expect(
      page.getByText(/GoWe did not respond within 30 s\./),
    ).toBeVisible();
    await expect(jobs.loadError.root).toHaveCount(0);
  });
});

test.describe("vaxpipe run page during a GoWe outage", () => {
  test("says the GoWe workflow service is unavailable, with a Retry, instead of an empty page", async ({
    page,
    context,
    baseURL,
  }) => {
    await signInDuringOutage(context, baseURL, { gowe: "maintenance" });
    await mockBackends(page, [...outagePassthroughOverrides.vaxpipe]);
    const runId = vaxpipeRunIds.running;
    const run = new VaxpipeRunPage(page, runId);
    const firstRead = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
        `/api/vaxpipe/submissions/${runId}`,
    );
    await page.goto(`/services/vaxpipe/runs/${runId}`);
    expect((await firstRead).status()).toBe(503);

    await expect(run.loadError.root).toBeVisible();
    await expect(run.loadError.root).toContainText(
      /the GoWe workflow service is unavailable/i,
    );
    await expect(run.loadError.root).not.toContainText("</");
    await expect(run.loadError.retryButton).toBeVisible();
    // Not the page of a run with nothing to show.
    await expect(run.steps).toHaveCount(0);
    await expect(run.progressBar).toHaveCount(0);
    // The page's own poll (20 s after a failed first read) has not fired, so
    // the one read so far is the first; the click must be what sends the next.
    expect(run.runReads).toHaveLength(1);

    const retried = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
        `/api/vaxpipe/submissions/${runId}`,
    );
    await run.loadError.retryButton.click();
    expect((await retried).status()).toBe(503);
    expect(run.runReads).toHaveLength(2);
    await expect(run.loadError.root).toBeVisible();
    await expect(run.loadError.retryButton).toHaveText("Retry");
  });
});
