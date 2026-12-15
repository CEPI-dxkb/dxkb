import { expect, type Page } from "@playwright/test";
import { ActionRail } from "./action-rail";
import { CollectionToolbar } from "./collection-toolbar";

export class TaxonomyCollectionPage {
  readonly toolbar: CollectionToolbar;
  readonly rail: ActionRail;

  constructor(readonly page: Page) {
    this.toolbar = new CollectionToolbar(page);
    this.rail = new ActionRail(page);
  }

  async searchFromWelcome(query: string): Promise<void> {
    await this.page.goto("/");
    const search = this.page.locator(".welcome-search-card form");
    await search.getByRole("combobox", { name: "Search type" }).click();
    await this.page.getByRole("option", { name: "Taxa" }).click();
    await search.getByRole("textbox").fill(query);
    await search.getByRole("button", { name: "Search", exact: true }).click();
  }

  async expectCollection(query: string): Promise<void> {
    await expect(this.page).toHaveURL(
      `/taxonomy?keyword=${encodeURIComponent(query)}`,
    );
    await expect(
      this.page
        .getByRole("banner")
        .getByRole("combobox", { name: "Search type" }),
    ).toContainText("Taxa");
    await expect(
      this.page.getByRole("banner").getByRole("textbox"),
    ).toHaveValue(query);
    await expect(this.toolbar.keyword()).toHaveValue("");
  }

  async expectTaxonVisible(taxonId: string): Promise<void> {
    await expect(
      this.page.getByRole("row", {
        name: new RegExp(`Select row ${taxonId}`),
      }),
    ).toBeVisible();
  }

  async selectTaxon(taxonId: string, taxonName: string): Promise<void> {
    await this.page
      .getByRole("checkbox", { name: `Select row ${taxonId}` })
      .check();
    await expect(
      this.page.getByRole("heading", { level: 3, name: taxonName }),
    ).toBeVisible();
    await expect(
      this.rail.tile("Taxon overview"),
    ).toBeEnabled();
  }

  async filterCollection(query: string): Promise<void> {
    await this.toolbar.fillKeyword(query);
  }

  /**
   * Selects the page with the header checkbox, then takes the footer's offer
   * of every result ("Select all N results"), which reads "All N selected".
   */
  async selectAllResults(): Promise<void> {
    await this.page
      .getByRole("checkbox", { name: "Select all rows on this page" })
      .check();
    await this.page
      .getByRole("button", { name: /^Select all [\d,]+ results$/ })
      .click();
    await expect(
      this.page.getByText(/^All [\d,]+ selected$/),
    ).toBeVisible();
  }

  /**
   * Reads "Refreshing results..." while the rows on screen belong to an
   * earlier query (placeholder data).
   */
  async expectRefreshing(refreshing: boolean): Promise<void> {
    await expect(
      this.page.getByText("Refreshing results...", { exact: true }),
    ).toHaveCount(refreshing ? 1 : 0);
  }

  /** Checked in a browser because jsdom computes no Tailwind styles. */
  async expectStaleRows(stale: boolean): Promise<void> {
    const notice = this.page.getByText("Loading results...", { exact: true });
    // By label, not role: a dialog the action opens can hide the region from
    // the accessibility tree.
    const body = this.page.locator('[aria-label="Taxa results table"] tbody');
    if (stale) {
      await expect(notice).toBeInViewport();
      await expect(notice).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(body).toHaveCSS("opacity", "0.5");
    } else {
      await expect(notice).toHaveCount(0);
      await expect(body).toHaveCSS("opacity", "1");
    }
  }

  servicesTile() {
    return this.rail.tile("Services");
  }

  async openServices(): Promise<void> {
    const services = this.servicesTile();
    await expect(services).toBeEnabled();
    await services.click();
  }

  /**
   * Closes the open service chooser with Escape and checks that focus is back
   * on Services, which was blocked (but stayed focusable) while the IDs
   * resolved.
   */
  async expectEscapeReturnsFocusToServices(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(
      this.page.getByRole("heading", { name: "Use selected Taxa in a service" }),
    ).toHaveCount(0);
    await expect(this.servicesTile()).toBeFocused();
  }

  async expectServiceOptions(): Promise<void> {
    await expect(
      this.page.getByRole("heading", {
        name: "Use selected Taxa in a service",
      }),
    ).toBeVisible();
    await expect(
      this.page.getByRole("button", { name: "BLAST against selected Taxa" }),
    ).toBeEnabled();
  }
}
