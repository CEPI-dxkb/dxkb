import { expect, type Locator, type Page } from "@playwright/test";

import { expectHydrated } from "./hydration";
import { ViewNavRail } from "./view-nav-rail";

export class OrganismLandingPage {
  readonly page: Page;
  readonly viewNav: ViewNavRail;
  readonly taxonomyLinks: Locator;
  /** The floating "Views" pill that opens the view sheet below `lg`. */
  readonly mobileViewsPill: Locator;
  /**
   * The doc-style tab's scroll region. It has no role, so it is found by test
   * id and kept to the showing copy (see `getKpi`).
   */
  readonly scrollRegion: Locator;
  /** The row under the navbar that holds the rail and the tab: `main`'s showing child. */
  readonly shell: Locator;

  constructor(page: Page) {
    this.page = page;
    this.viewNav = new ViewNavRail(page);
    this.taxonomyLinks = page.locator('a[href^="/taxonomy/"]');
    this.mobileViewsPill = page.getByRole("button", { name: /^Views:/ });
    this.scrollRegion = page
      .getByTestId("landing-scroll-region")
      .filter({ visible: true });
    this.shell = page
      .getByRole("main")
      .locator(":scope > *")
      .filter({ visible: true });
  }

  async goto(slug: string): Promise<void> {
    await this.page.goto(`/organisms/${slug}`);
    await expect(this.page.getByRole("heading", { level: 1 })).toBeVisible();
  }

  async scrollTo(top: number): Promise<void> {
    await this.scrollRegion.evaluate((element, y) => {
      element.scrollTo({ top: y, behavior: "instant" });
    }, top);
  }

  /**
   * The pill's opacity as painted: the product of its own and its ancestors',
   * since it hides by fading a wrapper.
   */
  async mobileViewsPillOpacity(): Promise<number> {
    return this.mobileViewsPill.evaluate((pill) => {
      let opacity = 1;
      for (let node: Element | null = pill; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity);
      }
      return opacity;
    });
  }

  /**
   * Before a screenshot: the streamed rail (its disabled views), the KPI tiles
   * and the named donuts have landed and no skeleton is left.
   */
  async waitForOverview(
    disabledViews: readonly string[],
    donuts: readonly string[],
  ): Promise<void> {
    await expect(this.viewNav.disabledViewButtons).toHaveText([
      ...disabledViews,
    ]);
    await expect(this.getKpi("Genomes")).toBeVisible();
    for (const title of donuts) {
      await this.expectDonut(title);
    }
    await expect(this.page.locator('[data-slot="skeleton"]')).toHaveCount(0);
  }

  // Visible only: React's hidden staged copy (`div[hidden]#S:n`) of streamed
  // cards matches CSS and test-id locators and trips strict mode.
  getKpi(label: string): Locator {
    return this.page
      .locator('[data-testid^="organism-kpi-"]')
      .filter({ hasText: label, visible: true });
  }

  getGenusCard(name: string): Locator {
    return this.page.getByRole("link", { name: `View ${name} genomes` });
  }

  // Role queries skip display:none, so the hidden duplicate of the responsive
  // mixed column does not trip strict mode.
  getPathogensToggle(family: string): Locator {
    return this.page.getByRole("button", {
      name: `Major human pathogens in ${family}`,
    });
  }

  // The wrapper that carries data-open: it fades while another card's panel is open.
  getFamilyCardWrapper(family: string): Locator {
    return this.getGenusCard(family).locator("xpath=ancestor::*[@data-open][1]");
  }

  /**
   * Every family card's pathogens toggle has its click handler, so a hover,
   * focus or click is not lost to hydration.
   */
  async waitForPathogensToggles(): Promise<void> {
    await expectHydrated(
      this.page.getByRole("button", { name: /^Major human pathogens in / }),
      "onClick",
      "the family cards' pathogens toggles did not hydrate",
    );
  }

  // The panel that unfolds under a family card (a labelled group, not a dialog).
  getPathogensPanel(family: string): Locator {
    return this.page.getByRole("group", {
      name: `Major human pathogens in ${family}`,
    });
  }

  // A donut with linked slices is a group (an img's children are
  // presentational); one without links is an img.
  expectDonut(title: string): Promise<void> {
    const name = `${title} distribution`;
    return expect(
      this.page
        .getByRole("group", { name })
        .or(this.page.getByRole("img", { name })),
    ).toBeVisible();
  }
}
