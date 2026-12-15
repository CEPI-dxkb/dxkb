import { expect, type Locator, type Page } from "@playwright/test";
import { CollectionToolbar } from "./collection-toolbar";
import { ViewNavRail } from "./view-nav-rail";

export class ExperimentPage {
  readonly page: Page;
  readonly toolbar: CollectionToolbar;
  readonly viewNav: ViewNavRail;

  constructor(page: Page) {
    this.page = page;
    this.toolbar = new CollectionToolbar(page);
    this.viewNav = new ViewNavRail(page);
  }

  async openMember(experimentId: string): Promise<void> {
    await this.page.getByRole("link", { name: experimentId, exact: true }).click();
    await expect(this.page).toHaveURL(`/experiment/${experimentId}`);
  }

  async openBiosets(): Promise<void> {
    await this.viewNav.tab("Biosets").click();
    await expect(this.page).toHaveURL(/\?tab=biosets$/);
  }

  /**
   * The collection's Biosets view, in the view nav: the action rail has a
   * "Biosets" tile too.
   */
  collectionBiosetsView(): Locator {
    return this.viewNav.tab("Biosets");
  }

  async openCollectionBiosets(): Promise<void> {
    await this.collectionBiosetsView().click();
    await expect(this.page).toHaveURL(/\/experiment\?.*tab=biosets/);
  }
}
