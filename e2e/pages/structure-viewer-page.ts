import type { Locator, Page } from "@playwright/test";

/** `/viewer/structure/<path>`: the header bar with Go back and the file name, above Mol*. */
export class StructureViewerPage {
  constructor(private readonly page: Page) {}

  goBackButton(): Locator {
    return this.page.getByRole("button", { name: /go back/i });
  }

  /**
   * The file name in the header bar beside Go back; scoping to that bar keeps
   * out Mol*'s log panel, which can also contain the path.
   */
  fileName(name: string): Locator {
    return this.goBackButton()
      .locator("xpath=..")
      .getByText(name, { exact: true });
  }
}
