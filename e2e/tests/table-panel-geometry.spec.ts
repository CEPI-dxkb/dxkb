import type { Locator } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  authSessionOverrides,
  buildJobsOverrides,
  journeyOverrides,
  mockLifecycleJobs,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";
import { JobsListPage, WorkspacePage } from "../pages";

/**
 * Opening the details panel narrows the table card but must not move its rows: the one-line
 * toolbar folds its controls instead of wrapping (`GridToolbar`'s `oneLine`), so the toolbar keeps
 * its height and the first row keeps its `y` (a row that slides under the pointer turns a
 * double-click into a click on the row above). Pinned at the two window sizes this was decided
 * for. Chromium only: the layout is the same CSS in every engine, and the other engines' font
 * metrics are covered by the journeys that click rows.
 */

interface Geometry {
  firstRowY: number | undefined;
  toolbarHeight: number | undefined;
}

async function measure(firstRow: Locator, toolbar: Locator): Promise<Geometry> {
  return {
    firstRowY: (await firstRow.boundingBox())?.y,
    toolbarHeight: (await toolbar.boundingBox())?.height,
  };
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
] as const) {
  const label = `${String(size.width)}x${String(size.height)}`;

  test.describe(`details panel keeps the rows in place at ${label}`, () => {
    test.beforeEach(async ({ page, browserName }) => {
      test.skip(
        browserName !== "chromium",
        "Layout geometry, pinned once in Chromium",
      );
      await page.setViewportSize(size);
    });

    test("workspace", async ({ page }) => {
      await applyBackendMocks(page, {
        overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
      });
      const workspace = new WorkspacePage(page);
      await workspace.goto();
      // Row 0 is the header row.
      const firstRow = workspace.listRegion().getByRole("row").nth(1);
      await expect(workspace.rowByName("sample.fastq")).toBeVisible();
      await expect(workspace.showDetailsButton).toBeVisible();

      await workspace.panels.settle();
      const closed = await measure(firstRow, workspace.toolbar);
      await workspace.showDetailsPanel();
      await expect(workspace.detailsPanel).toBeVisible();
      const open = await measure(firstRow, workspace.toolbar);
      await workspace.hideDetailsPanel();
      await expect(workspace.detailsPanel).toBeHidden();
      const closedAgain = await measure(firstRow, workspace.toolbar);

      expect(closed.firstRowY).toBeDefined();
      expect(open).toEqual(closed);
      expect(closedAgain).toEqual(closed);
    });

    test("jobs", async ({ page }) => {
      await applyBackendMocks(page, {
        overrides: [
          ...authSessionOverrides,
          ...buildJobsOverrides({ jobs: mockLifecycleJobs }),
          ...journeyOverrides,
        ],
      });
      const jobs = new JobsListPage(page);
      await jobs.goto();
      const [first] = mockLifecycleJobs;
      await jobs.waitForJob(first.id);
      // Row 0 is the header row.
      const firstRow = jobs.listRegion().getByRole("row").nth(1);

      // Jobs may open with its panel open: close it first, then open it.
      await jobs.rail.setPanelOpen(false);
      const closed = await measure(firstRow, jobs.toolbar());
      await jobs.rail.setPanelOpen(true);
      await expect(jobs.rail.body()).toBeVisible();
      const open = await measure(firstRow, jobs.toolbar());

      expect(closed.firstRowY).toBeDefined();
      expect(open).toEqual(closed);
    });
  });
}
