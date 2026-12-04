import type { Locator } from "@playwright/test";

import { applyBackendMocks, expect, test } from "../../mocks/backends";
import {
  authSessionOverrides,
  emptyBackendFallbackOverrides,
  jobsOverrides,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { VaxpipePage } from "../../pages";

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
    const vaxpipe = new VaxpipePage(page);
    await vaxpipe.goto();

    // The hero band itself, not its heading: the band pads 20px above the title,
    // so a band pulled up under the navbar by less than that would pass on the h1.
    const navbarBox = await boxOf(vaxpipe.navbar.header());
    const heroBox = await boxOf(vaxpipe.hero);
    expect(heroBox.y).toBeGreaterThanOrEqual(navbarBox.y + navbarBox.height);

    // The account button sits at the navbar's right edge, in its lower half too:
    // what is painted at its lower edge is the header, not the hero.
    expect(await vaxpipe.isAccountButtonLowerEdgePaintedByHeader()).toBe(true);
  });
});
