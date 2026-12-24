import type { Page } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  buildSharedListingOverrides,
  e2eUsername,
  journeyOverrides,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";
import { WorkspacePage, type RailBox } from "../pages";

/** Half a pixel of slack for sub-pixel layout. */
function expectInside(inner: RailBox, outer: RailBox, what: string): void {
  const slack = 0.5;
  expect(
    inner.left >= outer.left - slack &&
      inner.right <= outer.right + slack &&
      inner.top >= outer.top - slack &&
      inner.bottom <= outer.bottom + slack,
    `${what}: ${JSON.stringify(inner)} is not inside ${JSON.stringify(outer)}`,
  ).toBe(true);
}

/** The page's own scroll offset, which the rail's scrolling must never move. */
function pageScrollTop(page: Page): Promise<number> {
  return page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
}

/** Two files checked: the panel opens and Download shows its "2" bubble. */
async function selectTwoFiles(workspace: WorkspacePage): Promise<void> {
  await workspace.rowByName("sample.fastq").getByRole("checkbox").click();
  await workspace.rowByName("notes.json").getByRole("checkbox").click();
  await expect(workspace.tile("Download")).toHaveAccessibleName(
    "Download (2 selected)",
  );
  await expect(workspace.hideDetailsButton).toBeVisible();
  await workspace.panels.settle();
}

/** The tiles scroll in their own area, under a pinned toggle, without clipping the Download bubble (which reads `count`). */
async function expectTilesScrollInOwnArea(
  page: Page,
  workspace: WorkspacePage,
  count: string,
): Promise<void> {
  const rail = workspace.rail;
  const bubble = rail.tileBubble("Download");
  await expect(bubble).toHaveText(count);

  // No horizontal scrollbar, in the group or in the rail around it.
  const sideways = await rail.sidewaysOverflow();
  expect(sideways.group, "the Actions group's sideways overflow").toBeLessThanOrEqual(0);
  expect(sideways.rail, "the rail's sideways overflow").toBeLessThanOrEqual(0);

  // The bubble is not clipped: it lies inside the group's clip box with its ring, and it is what
  // is drawn at its own centre.
  expect((await rail.tilesScroll()).scrollTop).toBe(0);
  const bubbleBox = await rail.tileBubbleBoxWithRing("Download");
  expectInside(bubbleBox, await rail.tilesClipBox(), "the Download bubble and its ring");
  const hitIsBubble = await bubble.evaluate((el, centre) => {
    const hit = document.elementFromPoint(centre.x, centre.y);
    return hit !== null && (hit === el || el.contains(hit));
  }, {
    x: (bubbleBox.left + bubbleBox.right) / 2,
    y: (bubbleBox.top + bubbleBox.bottom) / 2,
  });
  expect(hitIsBubble, "the bubble's centre hits the bubble").toBe(true);

  // It scrolls: the tiles overflow the group, and the wheel over the rail moves the group alone.
  const extent = await rail.tilesScroll();
  expect(extent.scrollHeight).toBeGreaterThan(extent.clientHeight);
  const toggleBefore = await rail.toggle().boundingBox();
  const clip = await rail.tilesClipBox();
  await page.mouse.move((clip.left + clip.right) / 2, (clip.top + clip.bottom) / 2);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(async () => (await rail.tilesScroll()).scrollTop)
    .toBeGreaterThan(0);
  expect(await pageScrollTop(page)).toBe(0);

  // The toggle stays pinned with the group scrolled to its end.
  await rail.scrollTilesToEnd();
  await expect
    .poll(async () => {
      const scroll = await rail.tilesScroll();
      return scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1;
    })
    .toBe(true);
  expect((await rail.toggle().boundingBox())?.y).toBe(toggleBefore?.y);
  expect(await pageScrollTop(page)).toBe(0);
}

/** From the first tile, Tab walks the tiles (a blocked one stays a Tab stop) to Delete, the last, which starts below the group's visible box and scrolls into it. */
async function expectTabScrollsDeleteIntoView(
  page: Page,
  workspace: WorkspacePage,
): Promise<void> {
  const rail = workspace.rail;
  expect((await rail.tilesScroll()).scrollTop).toBe(0);
  const deleteTile = workspace.tile("Delete");
  const start = await rail.tileBox("Delete");
  expect(start.bottom).toBeGreaterThan((await rail.tilesClipBox()).bottom);

  await workspace.tile("View").focus();
  for (let press = 0; press < 15; press++) {
    if (await deleteTile.evaluate((el) => el === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(deleteTile).toBeFocused();
  await expect
    .poll(async () => {
      const tile = await rail.tileBox("Delete");
      const visible = await rail.tilesClipBox();
      return tile.top >= visible.top - 0.5 && tile.bottom <= visible.bottom + 0.5;
    })
    .toBe(true);
  expect(await pageScrollTop(page)).toBe(0);
}

/**
 * Eleven tiles in a folder, twelve on the workspace list: the Actions group scrolls on its own under the pinned toggle, the count bubble is not clipped, a focused tile scrolls into view and nothing scrolls sideways. Runs in all three browsers.
 */
test.describe("workspace rail in a short window", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await applyBackendMocks(page, {
      overrides: [...workspacePopulatedOverrides, ...journeyOverrides],
    });
  });

  test("the tiles scroll in their own area, under a pinned toggle, without clipping the bubble", async ({
    page,
  }) => {
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await selectTwoFiles(workspace);
    await expectTilesScrollInOwnArea(page, workspace, "2");
  });

  // Firefox makes an overflowing scroll area a Tab stop of its own; the group is not one, so the
  // first Tab from the toggle lands on the first tile in every engine.
  test("one Tab from the panel toggle focuses the first tile, not the scrolling group", async ({
    page,
  }) => {
    const workspace = new WorkspacePage(page);
    const rail = workspace.rail;
    await workspace.goto();
    await selectTwoFiles(workspace);
    const extent = await rail.tilesScroll();
    expect(extent.scrollHeight, "the tiles overflow their group").toBeGreaterThan(
      extent.clientHeight,
    );

    await rail.toggle().focus();
    await page.keyboard.press("Tab");
    await expect(rail.firstTile()).toBeFocused();
    await expect(rail.tiles()).not.toBeFocused();
  });

  test("Tab scrolls a focused tile into view", async ({ page }) => {
    const workspace = new WorkspacePage(page);
    await workspace.goto();
    await selectTwoFiles(workspace);
    await expectTabScrollsDeleteIntoView(page, workspace);
  });
});

test.describe("workspace list rail in a short window", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await applyBackendMocks(page, {
      overrides: [...buildSharedListingOverrides(), ...journeyOverrides],
    });
  });

  test("the twelve tiles, Share among them, scroll in their own area and Delete stays reachable", async ({
    page,
  }) => {
    const workspace = new WorkspacePage(page);
    await workspace.goto(`/workspace/${e2eUsername}`);
    await workspace.selectFile("home");
    await expect(workspace.tile("Download")).toHaveAccessibleName(
      "Download (1 selected)",
    );
    await expect(workspace.hideDetailsButton).toBeVisible();
    await workspace.panels.settle();
    await expect(workspace.rail.tiles().getByRole("button")).toHaveCount(12);
    await expect(workspace.tile("Share")).toBeVisible();

    await expectTilesScrollInOwnArea(page, workspace, "1");
    await workspace.rail.scrollTilesToStart();
    await expectTabScrollsDeleteIntoView(page, workspace);
  });
});
