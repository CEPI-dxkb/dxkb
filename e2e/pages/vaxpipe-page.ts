import { expect, type Locator, type Page } from "@playwright/test";

import { Navbar } from "./navbar";

const vaxpipePath = "/services/vaxpipe";

/**
 * Page object for the Vaxpipe submission page (`/services/vaxpipe`): a pipeline
 * canvas that breaks out of the services layout to use the whole viewport
 * width, with a hero band that meets the navbar.
 */
export class VaxpipePage {
  readonly page: Page;
  readonly navbar: Navbar;
  readonly heading: Locator;
  /**
   * The full-bleed wrapper the hero band is the first child of, found from the
   * heading. Its top edge is where the hero starts, which the heading's own
   * top is not: the hero pads 20px above the title.
   */
  readonly hero: Locator;
  /** The navbar's account button, at the header's right edge. */
  readonly accountButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.navbar = new Navbar(page);
    this.heading = page.getByRole("heading", { level: 1, name: "Vaxpipe" });
    this.hero = this.heading.locator(
      "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' full-bleed ')][1]",
    );
    this.accountButton = this.navbar.accountMenu();
  }

  async goto(): Promise<void> {
    await this.page.goto(vaxpipePath);
    await expect(this.heading).toBeVisible();
  }

  /**
   * Whether the point just above the account button's lower edge is painted by
   * the header, so nothing (the hero) has been drawn over the navbar's lower
   * half. The button sits in that half, so what is painted there is the button
   * when the layout is right.
   */
  async isAccountButtonLowerEdgePaintedByHeader(): Promise<boolean> {
    const box = await this.accountButton.boundingBox();
    if (!box) throw new Error("expected the account button to be laid out");
    return this.page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("header") != null,
      { x: box.x + box.width / 2, y: box.y + box.height - 2 },
    );
  }
}
