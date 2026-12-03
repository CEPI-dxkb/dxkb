import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  e2eUsername,
  genomeScenarioOverrides,
  journeyOverrides,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";

/**
 * One browser-tab title pattern (DXKBCORE-408), checked on the resolved
 * <title>: Next carries `title.template` only through segments that pass it
 * on, so a layout with a plain-string title would silently drop " | DXKB" from
 * every page below it, which unit tests of each page's metadata cannot see.
 */
test.describe("browser-tab titles", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      // /genome's grid reads /api/data/genome after hydration; Firefox can
      // still be loading when the title assertion passes, so it must be mocked.
      overrides: [
        ...genomeScenarioOverrides,
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
      ],
    });
  });

  for (const [path, title] of [
    ["/", "DXKB"],
    ["/genome", "Genomes | DXKB"],
    ["/services/blast", "BLAST | DXKB"],
    ["/settings", "Settings | DXKB"],
    // Below the workspace layout, which must pass the template on.
    [`/workspace/${e2eUsername}/home`, "Home | Workspace | DXKB"],
  ] as const) {
    test(`${path} is titled "${title}"`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveTitle(title);
    });
  }
});
