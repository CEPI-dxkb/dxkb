import type { Locator, Page } from "@playwright/test";
import { jobsPanelIds } from "@/constants/jobs-panels";
import { uiPreferenceDefinitions } from "@/lib/ui-preferences/definitions";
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
      const closed = await measure(firstRow, jobs.toolbar);
      await jobs.rail.setPanelOpen(true);
      await expect(jobs.rail.body()).toBeVisible();
      const open = await measure(firstRow, jobs.toolbar);

      expect(closed.firstRowY).toBeDefined();
      expect(open).toEqual(closed);
    });
  });
}

/**
 * A search box's placeholder against the room its input has: the text's width, measured with a
 * canvas in the input's computed font, and the input's content width (its `clientWidth` less its
 * horizontal padding). `toolbar` is the one-line toolbar's container width, which its container
 * queries read.
 */
interface PlaceholderFit {
  placeholder: string;
  textWidth: number;
  room: number;
  toolbar: number;
}

async function placeholderFit(input: Locator): Promise<PlaceholderFit> {
  await expect(input).toBeVisible();
  return input.evaluate(async (element: HTMLInputElement) => {
    await document.fonts.ready;
    const style = getComputedStyle(element);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("No 2D canvas context");
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const container = element.closest('[data-slot="grid-toolbar"]')?.parentElement;
    return {
      placeholder: element.placeholder,
      textWidth: Math.round(context.measureText(element.placeholder).width * 10) / 10,
      room:
        element.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight),
      toolbar: container?.clientWidth ?? 0,
    };
  });
}

/**
 * The one-line toolbar folds its search to a button under 14rem (`GridSearchInput`), so a toolbar
 * exactly 14rem (224px) wide is the narrowest that draws the box. Neither shell lets a drag take
 * the table card that narrow (Jobs keeps half the row, and stacked the card spans it), so the card
 * is given its width here: the toolbar's, plus the card's two 1px borders.
 */
async function cardWithToolbar(page: Page, toolbar: number): Promise<void> {
  await page.locator("[data-grid-card]").evaluate((card: HTMLElement, width) => {
    card.style.width = `${String(width)}px`;
  }, toolbar + 2);
}

test.describe("the search placeholder fits its box", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "Layout geometry, pinned once in Chromium");
  });

  test("jobs: at phone width, at 1280x720, at 1024x768 with a saved 40/60 split and in a 231px toolbar (the 224px one is recorded)", async ({
    page,
    context,
    baseURL,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...buildJobsOverrides({ jobs: mockLifecycleJobs }),
        ...journeyOverrides,
      ],
    });
    const jobs = new JobsListPage(page);
    const [first] = mockLifecycleJobs;
    const fits: Record<string, PlaceholderFit> = {};
    const open = async (size: { width: number; height: number }) => {
      await page.setViewportSize(size);
      await jobs.goto();
      await jobs.waitForJob(first.id);
      await jobs.panels.settle();
    };

    await open({ width: 390, height: 844 });
    fits["390x844"] = await placeholderFit(jobs.searchInput);

    await open({ width: 1280, height: 720 });
    await expect(jobs.rail.body()).toBeVisible();
    fits["1280x720"] = await placeholderFit(jobs.searchInput);

    // The table keeps half the row, so the saved 40% opens at 50%.
    await context.addCookies([
      {
        name: uiPreferenceDefinitions.jobsPanelLayout.cookieName,
        value: encodeURIComponent(
          JSON.stringify({ [jobsPanelIds.main]: 40, [jobsPanelIds.details]: 60 }),
        ),
        url: baseURL,
      },
    ]);
    await open({ width: 1024, height: 768 });
    await expect(jobs.rail.body()).toBeVisible();
    // The saved split was read: the table holds half the row, not the default 79%.
    const [mainWidth = 0, detailsWidth = 0] = await page
      .locator("[data-panel]")
      .evaluateAll((panels) => panels.map((panel) => panel.getBoundingClientRect().width));
    expect(Math.abs(mainWidth - detailsWidth)).toBeLessThanOrEqual(2);
    fits["1024x768 40/60"] = await placeholderFit(jobs.searchInput);

    await cardWithToolbar(page, 231);
    fits["231px toolbar"] = await placeholderFit(jobs.searchInput);
    expect(fits["231px toolbar"].toolbar).toBe(231);

    // A known limit, recorded and not asserted: a 224-230px toolbar draws the box but leaves the
    // input 60-66px, under the 66.4px "Search jobs" takes. On Jobs only a 242-248px viewport gives
    // that toolbar, below the 320px WCAG reflow width (1.4.10), so the shared kit stays as it is.
    await cardWithToolbar(page, 224);
    await expect(jobs.searchInput).toBeVisible();
    const narrowest = await placeholderFit(jobs.searchInput);
    expect(narrowest.toolbar).toBe(224);

    test.info().annotations.push({
      type: "jobs placeholder fit",
      description: JSON.stringify({ ...fits, narrowest }),
    });
    for (const [where, fit] of Object.entries(fits)) {
      expect(fit.placeholder).toBe("Search jobs");
      expect(fit.textWidth, `"Search jobs" at ${where}`).toBeLessThanOrEqual(fit.room);
    }
  });

  test("workspace: at phone width, beside the open panel at 1280x720 and 1024x768, and in a 264px toolbar (the 224px one is recorded)", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
    });
    const workspace = new WorkspacePage(page);
    const fits: Record<string, PlaceholderFit> = {};
    const open = async (size: { width: number; height: number }) => {
      await page.setViewportSize(size);
      await workspace.goto();
      await expect(workspace.rowByName("sample.fastq")).toBeVisible();
      await workspace.panels.settle();
    };

    await open({ width: 390, height: 844 });
    fits["390x844"] = await placeholderFit(workspace.searchInput);
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1024, height: 768 },
    ]) {
      await open(size);
      await workspace.showDetailsPanel();
      await expect(workspace.detailsPanel).toBeVisible();
      fits[`${String(size.width)}x${String(size.height)} panel open`] =
        await placeholderFit(workspace.searchInput);
    }

    await cardWithToolbar(page, 264);
    fits["264px toolbar"] = await placeholderFit(workspace.searchInput);
    expect(fits["264px toolbar"].toolbar).toBe(264);

    // A known limit, recorded and not asserted: a 224-263px toolbar draws the box but leaves the
    // input 60-99px, under the 99.7px "Search this folder" takes. Stacked, the toolbar is the
    // viewport less 18px (372px at 390px), so only a 242-281px viewport gives it, below the 320px
    // WCAG reflow width (1.4.10), as on Jobs.
    await cardWithToolbar(page, 224);
    await expect(workspace.searchInput).toBeVisible();
    const narrowest = await placeholderFit(workspace.searchInput);
    expect(narrowest.toolbar).toBe(224);

    test.info().annotations.push({
      type: "workspace placeholder fit",
      description: JSON.stringify({ ...fits, narrowest }),
    });
    for (const [where, fit] of Object.entries(fits)) {
      expect(fit.placeholder).toBe("Search this folder");
      expect(fit.textWidth, `"Search this folder" at ${where}`).toBeLessThanOrEqual(
        fit.room,
      );
    }
  });
});
