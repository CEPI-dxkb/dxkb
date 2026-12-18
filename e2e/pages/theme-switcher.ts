import { expect, type Page } from "@playwright/test";

import { expectHydrated } from "./hydration";

/**
 * The navbar's theme button for a signed-out visitor; signed-in users reach
 * the same options from the profile menu's Theme submenu.
 */
export class ThemeSwitcher {
  constructor(private readonly page: Page) {}

  async chooseMode(mode: "light" | "dark"): Promise<void> {
    await this.openMenu();
    await this.page
      .getByRole("menuitemradio", { name: mode === "dark" ? "Dark" : "Light" })
      .click();
    await this.page.keyboard.press("Escape");
    await expect(this.page.locator("html")).toHaveAttribute(
      "data-theme",
      `dxkb-${mode}`,
    );
  }

  async chooseSystem(): Promise<void> {
    await this.openMenu();
    await this.page.getByRole("menuitemradio", { name: "System" }).click();
    await this.page.keyboard.press("Escape");
  }

  async expectSelected(option: "Light" | "Dark" | "System"): Promise<void> {
    await this.openMenu();
    await expect(
      this.page.getByRole("menuitemradio", { name: option }),
    ).toBeChecked();
    await this.page.keyboard.press("Escape");
  }

  private async openMenu(): Promise<void> {
    const trigger = this.page.getByRole("button", {
      name: "Open theme selector",
    });
    await expectHydrated(
      trigger,
      "onClick",
      "the theme selector never hydrated",
    );
    await trigger.click();
  }
}
