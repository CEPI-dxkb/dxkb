import type { Locator } from "@playwright/test";

import { applyBackendMocks, expect, test } from "../../mocks/backends";
import {
  authSessionOverrides,
  emptyBackendFallbackOverrides,
  jobsOverrides,
  workspaceOverrides,
} from "../../fixtures/overrides";

// The Vaxpipe page breaks out of the services layout to use the whole viewport
// width, with a hero that meets the navbar. It once pulled the hero 40px too far
// up and painted it over the navbar's lower half (the logo and the right-hand
// controls were cut off), because `-my-16` still assumed `main` had padding.

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("expected the element to be laid out");
  return box;
}

test.describe("vaxpipe page layout", () => {
  test("the hero starts below the navbar and covers none of it", async ({
    page,
  }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspaceOverrides,
        ...jobsOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
    await page.goto("/services/vaxpipe");
    const navbar = page.getByRole("banner");
    const heading = page.getByRole("heading", { level: 1, name: "Vaxpipe" });
    await expect(heading).toBeVisible();

    const navbarBox = await boxOf(navbar);
    const headingBox = await boxOf(heading);
    expect(headingBox.y).toBeGreaterThanOrEqual(navbarBox.y + navbarBox.height);

    // The account button sits at the navbar's right edge, in its lower half too:
    // what is painted at its centre is the button, not the hero.
    const box = await boxOf(navbar.getByRole("button", { name: "Account menu" }));
    const paintedInNavbar = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("header") != null,
      { x: box.x + box.width / 2, y: box.y + box.height - 2 },
    );
    expect(paintedInNavbar).toBe(true);
  });
});
