import { expect, type Locator, type Page } from "@playwright/test";

import { waitForMountEffects } from "./hydration";

// The window event CommandPalette opens on (COMMAND_PALETTE_OPEN_EVENT in
// src/components/search/command-palette-events.ts).
const openEvent = "dxkb:open-command-palette";

const modifierKey = process.platform === "darwin" ? "Meta" : "Control";

/**
 * The global command palette. Its listeners attach in a mount effect, and its
 * dialog loads on first open, so nothing shows until that load finishes. Cmd+K
 * toggles the palette: a second press while the dialog loads closes it again.
 */
export class CommandPalette {
  constructor(private readonly page: Page) {}

  dialog(): Locator {
    return this.page.getByRole("dialog", { name: /command palette/i });
  }

  /**
   * Opens the palette through its open event, which only ever opens it, so
   * sending it again until the dialog shows is safe (an event sent before the
   * listener attached is lost).
   */
  async open(): Promise<Locator> {
    const dialog = this.dialog();
    await expect(async () => {
      await this.page.evaluate((name) => {
        window.dispatchEvent(new CustomEvent(name));
      }, openEvent);
      await expect(dialog).toBeVisible();
    }).toPass({ timeout: 10_000 });
    return dialog;
  }

  /**
   * Opens the palette with one Cmd+K (Ctrl+K off macOS), pressed once the
   * page's mount effects have run, so the keydown listener is attached.
   */
  async openWithShortcut(): Promise<Locator> {
    await waitForMountEffects(this.page);
    await this.page.keyboard.press(`${modifierKey}+K`);
    const dialog = this.dialog();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    return dialog;
  }
}
