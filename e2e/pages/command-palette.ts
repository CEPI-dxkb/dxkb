import { expect, type Locator, type Page } from "@playwright/test";

import { waitForMountEffects } from "./hydration";

// The window event CommandPalette opens on (COMMAND_PALETTE_OPEN_EVENT in
// src/components/search/command-palette-events.ts).
const openEvent = "dxkb:open-command-palette";

const modifierKey = process.platform === "darwin" ? "Meta" : "Control";

/**
 * The global command palette: its listeners attach in a mount effect and its
 * dialog loads on first open, so nothing shows until then. Cmd+K toggles it, so
 * a second press while the dialog loads closes it again.
 */
export class CommandPalette {
  constructor(private readonly page: Page) {}

  dialog(): Locator {
    return this.page.getByRole("dialog", { name: /command palette/i });
  }

  /**
   * Resends the open event, which only opens (unlike the Cmd+K toggle), until
   * the dialog shows, since an event sent before the listener attached is lost;
   * returns it ready for typing.
   */
  async open(): Promise<Locator> {
    const dialog = this.dialog();
    await expect(async () => {
      await this.page.evaluate((name) => {
        window.dispatchEvent(new CustomEvent(name));
      }, openEvent);
      await expect(dialog).toBeVisible();
    }).toPass({ timeout: 10_000 });
    return this.readyForTyping(dialog);
  }

  /**
   * Opens the palette with one Cmd+K (Ctrl+K off macOS), pressed once the
   * page's mount effects have run so the keydown listener is attached, and
   * returns it ready for typing.
   */
  async openWithShortcut(): Promise<Locator> {
    await waitForMountEffects(this.page);
    await this.page.keyboard.press(`${modifierKey}+K`);
    const dialog = this.dialog();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    return this.readyForTyping(dialog);
  }

  /**
   * The input takes focus after the dialog shows (WebKit under CI load lags
   * tens of ms), and keys pressed in between are lost.
   */
  private async readyForTyping(dialog: Locator): Promise<Locator> {
    await expect(dialog.getByRole("combobox")).toBeFocused({ timeout: 10_000 });
    return dialog;
  }
}
