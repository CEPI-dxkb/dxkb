import { expect, type Page } from "@playwright/test";
import { CollectionToolbar } from "./collection-toolbar";

export class ExperimentPage {
  readonly page: Page;
  readonly toolbar: CollectionToolbar;

  constructor(page: Page) {
    this.page = page;
    this.toolbar = new CollectionToolbar(page);
  }

  async openMember(experimentId: string): Promise<void> {
    await this.page.getByRole("link", { name: experimentId, exact: true }).click();
    await expect(this.page).toHaveURL(`/experiment/${experimentId}`);
  }

  async openBiosets(): Promise<void> {
    await this.page.getByRole("button", { name: "Biosets" }).click();
    await expect(this.page).toHaveURL(/\?tab=biosets$/);
  }

  async openCollectionBiosets(): Promise<void> {
    await this.page
      .getByRole("button", { name: "Biosets", exact: true })
      .click();
    await expect(this.page).toHaveURL(/\/experiment\?.*tab=biosets/);
  }
}
