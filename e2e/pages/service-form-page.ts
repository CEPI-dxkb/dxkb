import { expect, type Page, type Locator } from "@playwright/test";

import { expectHydrated } from "./hydration";

/**
 * Page object for service forms; for interactions not covered here, use
 * `page` directly (WorkspaceObjectSelector has too many service-specific
 * quirks for one helper).
 */
export class ServiceFormPage {
  readonly page: Page;
  readonly heading: Locator;

  constructor(page: Page, headingText: string | RegExp) {
    this.page = page;
    this.heading = page.getByRole("heading", { level: 1, name: headingText });
  }

  async goto(path: string): Promise<void> {
    await this.page.goto(path);
    await expect(this.heading).toBeVisible();
  }

  /**
   * Waits for the form's Reset button to get its click handler: the form
   * hydrates with it, and a click or key press made earlier is lost (a submit
   * then reloads the page).
   */
  async waitForHydration(): Promise<void> {
    await expectHydrated(
      this.page.getByRole("button", { name: "Reset", exact: true }),
      "onClick",
      "the service form did not hydrate",
    );
  }

  /** The form's submit button; only a mounted service form has one (the signed-out preview has just "Sign In"). */
  submitButton(submitLabel: string | RegExp): Locator {
    return this.page.getByRole("button", { name: submitLabel });
  }

  /** The structure services' PDB ID box (`RcsbEntryIdInput`). */
  pdbIdBox(): Locator {
    return this.page.getByRole("combobox", { name: "PDB ID" });
  }

  /**
   * The IDs the PDB ID box lists: the options of the listbox its `aria-controls` names, so no other option list on
   * the page counts. The box names its list only while the list is open, so open it first.
   */
  async pdbIdOptions(): Promise<Locator> {
    const box = this.pdbIdBox();
    await expect(box).toHaveAttribute("aria-controls", /\S/);
    const listId = await box.getAttribute("aria-controls");
    if (!listId) throw new Error("The PDB ID box names no list");
    return this.page.locator(`[id="${listId}"]`).getByRole("option");
  }

  /** The PDB ID field's error for a well-formed ID that RCSB does not list. */
  unknownPdbIdError(): Locator {
    return this.page.getByText("Invalid PDB ID: it is not in the RCSB entry list.");
  }

  async submit(submitLabel: string | RegExp): Promise<void> {
    await this.submitButton(submitLabel).click();
  }

  /** Text in the page header's summary (the service's `serviceCatalog` description). */
  description(text: string | RegExp): Locator {
    return this.page
      .locator("header")
      .filter({ has: this.heading })
      .getByText(text);
  }

  /**
   * The heading of the signed-out preview (`SignedOutServicePreview`), shown
   * instead of the form. The sign-in form sits under this heading.
   */
  signInPrompt(serviceTitle: string): Locator {
    return this.page.getByRole("heading", {
      level: 2,
      name: `Sign in to use ${serviceTitle}`,
    });
  }

  /** The preview's sign-up link, which carries the page (and its rerun key) as `redirect`. */
  previewSignUpLink(): Locator {
    return this.page.getByRole("link", { name: "Sign up on DXKB" });
  }

  /** Opens a signed-out service page and waits for its preview, without expecting a redirect. */
  async gotoSignedOut(path: string, serviceTitle: string): Promise<void> {
    await this.page.goto(path);
    await expect(this.heading).toBeVisible();
    await expect(this.signInPrompt(serviceTitle)).toBeVisible();
  }
}
