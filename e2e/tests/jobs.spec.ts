import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  buildJobsOverrides,
  journeyOverrides,
  mockJobs,
  workspacePopulatedOverrides,
  type MockJob,
} from "../fixtures/overrides";
import { JobsListPage, WorkspacePage } from "../pages";

test.describe("jobs page", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
      ],
    });
  });

  test("a status filter, a search and Archived survive leaving the page, Back, and a refresh", async ({
    page,
  }) => {
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");

    await jobs.filterByStatus("Completed");
    await expect(jobs.archivedSwitch()).not.toBeChecked();
    await jobs.archivedSwitch().click();
    await jobs.search("assembly");
    await jobs.expectUrlParams({
      status: "completed",
      q: "assembly",
      archived: "true",
    });

    const expectFiltersRestored = async () => {
      await jobs.expectUrlParams({
        status: "completed",
        q: "assembly",
        archived: "true",
      });
      await jobs.expectStatuses(["Completed"]);
      await jobs.expectSearch("assembly");
      await expect(jobs.archivedSwitch()).toBeChecked();
      await expect(jobs.rowById("job-001")).toBeVisible();
    };

    // The mocked job has no output path; the navbar Workspace menu uses the client
    // router, making Back a Next popstate (a page.goto would be a document load).
    await jobs.openWorkspaceHomeFromNavbar();
    const workspace = new WorkspacePage(page);
    await expect(page).toHaveURL(/\/workspace\/e2e-test-user@patricbrc\.org\/home$/);
    // The home root's header carries no crumb trail; its title is the username.
    await workspace.waitForBrowser();
    await expect(workspace.title).toHaveText("e2e-test-user");
    await page.goBack();
    await expect(jobs.heading).toBeVisible();
    await expectFiltersRestored();

    await page.reload();
    await expect(jobs.heading).toBeVisible();
    await expectFiltersRestored();
  });

  test("a date range from the URL shows in the date filter", async ({ page }) => {
    const jobs = new JobsListPage(page);
    await jobs.goto("?from=2026-09-01&to=2026-09-10");

    await jobs.expectDateFilter("Between Sep 1, 2026 → Sep 10, 2026");
  });

  test("Back steps through discrete changes one at a time", async ({ page }) => {
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");

    await jobs.filterByStatus("Completed");
    await jobs.expectUrlParams({ status: "completed", sort: null });
    await jobs.sortBy("Start");
    await jobs.expectUrlParams({ status: "completed", sort: "start_time:asc" });
    await jobs.expectSort("Start", "ascending");
    await jobs.expectSort("Submit", "none");

    await page.goBack();
    await jobs.expectUrlParams({ status: "completed", sort: null });
    await jobs.expectStatuses(["Completed"]);
    await jobs.expectSort("Start", "none");
    await jobs.expectSort("Submit", "descending");

    await page.goBack();
    await expect(page).toHaveURL(/\/jobs$/);
    await jobs.expectStatuses([]);
  });

  test("a search is its own Back step after a filter change", async ({ page }) => {
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");

    await jobs.filterByStatus("Completed");
    await jobs.expectUrlParams({ status: "completed", q: null });
    await jobs.search("assem");
    await jobs.expectUrlParams({ status: "completed", q: "assem" });
    await jobs.search("assembly");
    await jobs.expectUrlParams({ status: "completed", q: "assembly" });

    await page.goBack();
    await jobs.expectUrlParams({ status: "completed", q: null });
    await jobs.expectStatuses(["Completed"]);
    await jobs.expectSearch("");

    await page.goBack();
    await expect(page).toHaveURL(/\/jobs$/);
    await jobs.expectStatuses([]);
  });
});

test.describe("jobs page at phone width", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
    });
  });

  test("phone width: the details panel starts closed, a selection opens it under the list, and the toggle closes it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const jobs = new JobsListPage(page);
    await jobs.goto();
    await jobs.waitForJob("job-001");
    await jobs.panels.settle();

    // Stacked below md and closed: the rail is a row under the list, its toggle says Show.
    await expect(jobs.stackedDetailsPanel).toBeVisible();
    await expect(jobs.rail.body()).toBeHidden();
    await expect(jobs.rail.toggle()).toHaveAccessibleName("Show details panel");

    // A selection opens the details panel under the list, full width.
    await jobs.selectJob("job-001");
    await expect(jobs.stackedDetailsPanel.locator(jobs.rail.body())).toBeVisible();
    await jobs.panels.settle();
    const list = await jobs.listRegion().boundingBox();
    const panel = await jobs.stackedDetailsPanel.boundingBox();
    if (!list || !panel) throw new Error("The list or the details panel is not rendered");
    // The list spans the row (the card's 1px borders aside), as the panel under it does.
    expect(Math.abs(list.width - panel.width)).toBeLessThanOrEqual(2);
    expect(panel.y).toBeGreaterThanOrEqual(list.y + list.height);

    // The tiles lie in a row inside the rail, so Kill is within the panel instead of clipped below it.
    const viewTile = await jobs.actionButton("View").boundingBox();
    const killLocator = jobs.killTileAnyState();
    const killTile = await killLocator.boundingBox();
    const railBox = await jobs.stackedDetailsPanel.boundingBox();
    if (!viewTile || !killTile || !railBox) throw new Error("A rail tile is not rendered");
    expect(Math.abs(killTile.y - viewTile.y)).toBeLessThanOrEqual(1);
    expect(killTile.y + killTile.height).toBeLessThanOrEqual(railBox.y + railBox.height + 1);
    // The tile row scrolls sideways in the 390px rail, so Kill can still be reached.
    await killLocator.scrollIntoViewIfNeeded();
    await expect(killLocator).toBeInViewport();

    // The toggle closes it again.
    await jobs.rail.setPanelOpen(false);
    await expect(jobs.rail.body()).toBeHidden();
    await expect(jobs.stackedDetailsPanel).toBeVisible();
  });
});

test.describe("jobs status filter", () => {
  // A failed job beside the journey's completed and running ones, so Failed and Running each list a row.
  const failedJob: MockJob = {
    id: "job-003",
    app: "GenomeAnnotation",
    status: "failed",
    submit_time: "2026-04-10T08:00:00Z",
    start_time: "2026-04-10T08:05:00Z",
    completed_time: "2026-04-10T08:20:00Z",
    owner: "e2e-test-user",
    parameters: {},
  };

  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        // First, so its list, counts and job reads win over the journey's (first match wins). The list mock
        // filters by the request's `statuses`, as the route does.
        ...buildJobsOverrides({ jobs: [...mockJobs, failedJob] }),
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
      ],
    });
  });

  test("Failed and Running picked in Filters, then the Running chip turned off: the address and the list read follow each step", async ({
    page,
  }) => {
    const jobs = new JobsListPage(page);
    const reads = jobs.recordListReads();
    await jobs.goto();
    await expect(jobs.headerLabel()).toHaveText("Jobs");
    await jobs.waitForJob("job-001");
    await jobs.waitForJob("job-003");
    // The whole list: the read sends no statuses.
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.at(-1)).not.toHaveProperty("statuses");

    await jobs.filterByStatus("Failed");
    await jobs.expectQuery("?status=failed");
    await expect.poll(() => reads.at(-1)?.statuses).toEqual(["failed"]);
    await expect(jobs.rowById("job-003")).toBeVisible();
    await expect(jobs.rowById("job-001")).toHaveCount(0);
    await expect(jobs.rowById("job-002")).toHaveCount(0);

    // A second group joins the first; the address and the read list them in the filter's order, not the
    // order they were picked.
    await jobs.filterByStatus("Running");
    await jobs.expectQuery("?status=running&status=failed");
    await expect
      .poll(() => reads.at(-1)?.statuses)
      .toEqual(["running", "failed"]);
    await expect(jobs.rowById("job-002")).toBeVisible();
    await expect(jobs.rowById("job-003")).toBeVisible();
    await expect(jobs.rowById("job-001")).toHaveCount(0);
    await expect(jobs.statusChip("Running")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(jobs.statusChip("Failed")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(jobs.statusChip("Completed")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    // The footer chip takes its group out of the filter and leaves the other. The list for Failed alone was read
    // at the first step and is still fresh (the client's 60 s stale time), so the page shows it from the cache
    // without a new read: the rows are that answer's (the mock lists job-002 only for a read that asks for Running).
    await jobs.statusChip("Running").click();
    await jobs.expectQuery("?status=failed");
    await expect(jobs.rowById("job-002")).toHaveCount(0);
    await expect(jobs.rowById("job-003")).toBeVisible();
    // The Updated button re-reads the list the page now shows, whatever its freshness: that read asks for Failed
    // alone.
    const readsBeforeRefresh = reads.length;
    await jobs.updatedButton().click();
    await expect.poll(() => reads.length).toBeGreaterThan(readsBeforeRefresh);
    expect(reads.at(-1)?.statuses).toEqual(["failed"]);
    await jobs.expectQuery("?status=failed");
    await expect(jobs.rowById("job-003")).toBeVisible();
    await expect(jobs.rowById("job-002")).toHaveCount(0);
    await expect(jobs.statusChip("Running")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(jobs.statusChip("Failed")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await jobs.expectStatuses(["Failed"]);
  });
});
