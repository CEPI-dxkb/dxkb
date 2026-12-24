import { expect, type Page, type Locator } from "@playwright/test";

import { awaitPanelLayoutCommitted } from "../a11y/settle";
import { escapeRegExp } from "../support/regexp";
import { ActionRail } from "./action-rail";
import { ErrorAlert } from "./error-alert";
import { PanelSplit } from "./panel-split";

/** A file for `dropFiles`, built in the page (a `File` cannot cross from Node). */
export interface DroppedFile {
  name: string;
  mimeType: string;
  content: string;
}

/**
 * The Share dialog ("Share <workspace>"): a search box for people, the list of who has access (the
 * owner first), the public switch and Save. Search results draw in a popup outside the dialog.
 */
export class ShareDialogPage {
  readonly dialog: Locator;
  readonly searchBox: Locator;
  readonly members: Locator;
  readonly publicSwitch: Locator;
  readonly saveButton: Locator;
  readonly cancelButton: Locator;
  /** The destructive alert a failed save leaves in the dialog. */
  readonly saveError: Locator;

  constructor(
    readonly page: Page,
    workspaceName: string,
  ) {
    this.dialog = page.getByRole("dialog", { name: `Share ${workspaceName}` });
    this.searchBox = this.dialog.getByRole("combobox", {
      name: "Add people",
      exact: true,
    });
    this.members = this.dialog.getByRole("list", { name: "People with access" });
    this.publicSwitch = this.dialog.getByRole("switch", {
      name: "Publicly readable",
    });
    this.saveButton = this.dialog.getByRole("button", {
      name: /^Save/,
    });
    this.cancelButton = this.dialog.getByRole("button", {
      name: "Cancel",
      exact: true,
    });
    this.saveError = this.dialog.getByRole("alert").filter({
      hasText: "Sharing was not saved",
    });
  }

  /** One row of "People with access", by the name it shows (the owner's first). */
  member(name: string): Locator {
    return this.members.getByRole("listitem").filter({ hasText: name });
  }

  /** A member's permission select ("Can view" or "Can edit"). */
  permissionSelect(name: string): Locator {
    return this.dialog.getByRole("combobox", {
      name: `Permission for ${name}`,
      exact: true,
    });
  }

  /** Types `text` and picks the result whose name starts with `result`; the dialog adds it as "Can view". */
  async addPerson(text: string, result: string): Promise<void> {
    await this.searchBox.fill(text);
    await this.page
      .getByRole("option", { name: new RegExp(`^${escapeRegExp(result)}\\b`) })
      .click();
  }

  async setPermission(name: string, label: "Can view" | "Can edit"): Promise<void> {
    await this.permissionSelect(name).click();
    await this.page.getByRole("option", { name: label, exact: true }).click();
  }
}

/**
 * Page object for `/workspace/*`; rows are found by role "row" and visible
 * text, which is stable across the virtual scroller.
 *
 * The page is a `PageHeader` (the folder's name as its h1, a "Breadcrumb" nav),
 * then the table card (`GridCard`) beside the action rail and its details
 * panel (`ActionPanelShell`).
 */
export class WorkspacePage {
  readonly page: Page;
  /** The header's h1: the current folder's name, or the place's own name at a root. */
  readonly title: Locator;
  /**
   * The header's ancestor trail (`PageHeaderCrumbs`, a nav named "Breadcrumb"):
   * a link per folder above the current one. Absent at a root (the home
   * folder, the shared list, the public list), where the title alone names it.
   */
  readonly breadcrumbs: Locator;
  /** The table card (`[data-grid-card]`): the toolbar, the list, the footer, and the file drop target. */
  readonly tableCard: Locator;
  /** The card's one-line toolbar (`GridToolbar`), whose height the details panel must not change. */
  readonly toolbar: Locator;
  readonly searchInput: Locator;
  /** The footer's Updated button ("Updated 11:36:00 AM. Refresh now"), which re-reads the folder. */
  readonly refreshButton: Locator;
  /** In the toolbar while the card is at least 24rem wide (icon-only, same name, under 48rem); a "More actions" item narrower. */
  readonly newFolderButton: Locator;
  /** As `newFolderButton`; the empty folder's own link is "Upload a file", so this never matches it. */
  readonly uploadButton: Locator;
  /** The toolbar's overflow menu; its name gains ", 1 active" while a folded Hidden files is on. */
  readonly moreActionsButton: Locator;
  readonly showDetailsButton: Locator;
  readonly hideDetailsButton: Locator;
  /** The open details panel's body (`<aside aria-label="Details">`); absent while closed. */
  readonly detailsPanel: Locator;
  /** The panel below the table under `md`, where the shell stacks (its own panel id). */
  readonly stackedDetailsPanel: Locator;
  readonly rail: ActionRail;
  readonly panels: PanelSplit;
  readonly notFoundDialog: Locator;

  /** The empty-folder message, shown once the listing has loaded with no rows. */
  emptyState(): Locator {
    return this.page.getByText("This folder is empty");
  }

  constructor(page: Page) {
    this.page = page;
    this.notFoundDialog = page.getByRole("alertdialog", {
      name: "Folder not found",
    });
    this.title = page.getByRole("main").getByRole("heading", { level: 1 });
    this.breadcrumbs = page
      .getByRole("main")
      .getByRole("navigation", { name: "Breadcrumb", exact: true });
    this.tableCard = page.locator("[data-grid-card]");
    this.toolbar = this.tableCard.locator('[data-slot="grid-toolbar"]');
    this.searchInput = this.tableCard.getByRole("searchbox", {
      name: "Search this folder",
      exact: true,
    });
    this.refreshButton = this.tableCard.getByRole("button", {
      name: /^Updated .*Refresh now$/,
    });
    this.newFolderButton = this.tableCard.getByRole("button", {
      name: /^new folder$/i,
    });
    this.uploadButton = this.tableCard.getByRole("button", {
      name: /^upload$/i,
    });
    this.moreActionsButton = this.tableCard.getByRole("button", {
      name: /^More actions/,
    });
    this.rail = new ActionRail(page);
    this.showDetailsButton = page.getByRole("button", {
      name: "Show details panel",
      exact: true,
    });
    this.hideDetailsButton = page.getByRole("button", {
      name: "Hide details panel",
      exact: true,
    });
    this.detailsPanel = this.rail.body();
    this.stackedDetailsPanel = page.locator(
      '[data-panel][id="workspace-details-stacked"]',
    );
    this.panels = new PanelSplit(page);
  }

  /** Opens a folder and waits for the browser (not its loading skeleton, which has no h1). */
  async goto(path?: string): Promise<void> {
    const target = path ?? "/workspace/e2e-test-user@patricbrc.org/home";
    await this.page.goto(target);
    await this.waitForBrowser();
  }

  /** The header's h1 is drawn only once the browser replaces its loading skeleton. */
  async waitForBrowser(): Promise<void> {
    await expect(this.title).toBeVisible();
    await expect(this.tableCard).toBeVisible();
  }

  /** `title` names where it failed: home root vs a deeper folder. */
  loadError(title: string): ErrorAlert {
    return new ErrorAlert(this.page, title);
  }

  /** The list's scroll region: a Tab stop whose keys move the cursor and the selection. */
  listRegion(): Locator {
    return this.page.getByRole("region", { name: "Workspace items", exact: true });
  }

  /** The dialog Delete opens, which asks before anything is deleted. */
  deleteDialog(): Locator {
    return this.page.getByRole("alertdialog", { name: "Delete from workspace" });
  }

  rowByName(name: string): Locator {
    return this.page.getByRole("row").filter({
      has: this.page.getByRole("cell", { name, exact: true }),
    });
  }

  /**
   * The row's select box wrapper, drawn at opacity 0 until the row is hovered or focused, or
   * anything is selected (the files look's reveal).
   */
  rowCheckboxReveal(name: string): Locator {
    return this.rowByName(name).locator('[data-reveal="row"]');
  }

  /** The type icon in a row's chip; a shared or favorite folder draws its own. */
  rowTypeIcon(name: string): Locator {
    return this.rowByName(name).locator("[data-kind] svg");
  }

  /** One rail tile by its sentence-case label ("MSA viewer"); a count suffix still matches. */
  tile(label: string): Locator {
    return this.rail.tile(label);
  }

  /** The dialog the Share tile opens, for the workspace named `workspaceName`. */
  shareDialog(workspaceName: string): ShareDialogPage {
    return new ShareDialogPage(this.page, workspaceName);
  }

  /** A toast whose text contains `text` (sonner's, shown over the page for a few seconds). */
  toast(text: string): Locator {
    return this.page.locator("[data-sonner-toast]", { hasText: text });
  }

  /** The Hidden files switch, in the toolbar while the card is at least 56rem wide. */
  hiddenFilesSwitch(): Locator {
    return this.tableCard.getByRole("switch", { name: "Hidden files" });
  }

  /** A type in the open Type filter, by the label the list's Type column shows ("JSON"); its count follows. */
  typeOption(label: string): Locator {
    return this.page.getByRole("option", {
      name: new RegExp(`^${escapeRegExp(label)}\\b`),
    });
  }

  /** Hidden files in the open "More actions" menu, where it folds under 56rem. */
  hiddenFilesMenuItem(): Locator {
    return this.page.getByRole("menuitemcheckbox", { name: "Hidden files" });
  }

  /** The Type filter's trigger, "Filters" (or "Filters, 1 active" while a type is picked). */
  typeFilter(): Locator {
    return this.tableCard.getByRole("button", {
      name: /^Filters(?:, \d+ active)?$/,
    });
  }

  /**
   * Selects by a click on the row's centre. At desktop widths that is the Size column, clear of
   * the Name cell, whose folder and job-result names are links (a click there navigates).
   */
  async selectFile(name: string): Promise<void> {
    await this.rowByName(name).click();
  }

  async enterFolder(name: string): Promise<void> {
    await this.rowByName(name).first().dblclick();
  }

  /**
   * Drags `files` over the table card and drops them, as an OS file drag would: the card's
   * handlers see a `DataTransfer` whose `types` include "Files", and the events bubble because
   * React listens at the root. Returns whether the card accepted the drag (see `dragFilesOver`).
   */
  async dropFiles(files: readonly DroppedFile[]): Promise<boolean> {
    return this.dragFilesOver(files, { drop: true });
  }

  /**
   * `dragenter` and `dragover` (and `drop`, when asked) with `files` on the table card; returns
   * whether it accepted the drag, since a drop target cancels `dragover` and a card that takes no
   * files never does. The flag is settled on return, unlike the overlay, which waits for a render.
   */
  async dragFilesOver(
    files: readonly DroppedFile[],
    { drop = false }: { drop?: boolean } = {},
  ): Promise<boolean> {
    const dataTransfer = await this.page.evaluateHandle((specs) => {
      const transfer = new DataTransfer();
      for (const { name, mimeType, content } of specs) {
        transfer.items.add(new File([content], name, { type: mimeType }));
      }
      return transfer;
    }, files);
    const events = drop
      ? (["dragenter", "dragover", "drop"] as const)
      : (["dragenter", "dragover"] as const);
    let accepted = false;
    for (const type of events) {
      const prevented = await this.tableCard.evaluate(
        (card, { type, transfer }) => {
          const event = new DragEvent(type, {
            dataTransfer: transfer,
            bubbles: true,
            cancelable: true,
          });
          card.dispatchEvent(event);
          return event.defaultPrevented;
        },
        { type, transfer: dataTransfer },
      );
      if (type === "dragover") accepted = prevented;
    }
    await dataTransfer.dispose();
    return accepted;
  }

  /** Waits two animation frames: long enough for a render an event started to commit and paint. */
  async nextFrames(): Promise<void> {
    await this.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
  }

  /** The overlay the card draws while files are dragged over it. */
  dropOverlay(): Locator {
    return this.tableCard.getByTestId("grid-drop-overlay");
  }

  /**
   * Waits for the side-by-side panel group to stop moving: it collapses the
   * details panel from a client effect, and a click in that window loses its
   * `mouseup` target so the dialog never opens. Below `md` the stacked shell
   * has no geometry to wait for, so this returns at once.
   */
  private async awaitToolbarStable(): Promise<void> {
    await awaitPanelLayoutCommitted(this.page);
  }

  async showDetailsPanel(): Promise<void> {
    await this.awaitToolbarStable();
    await this.showDetailsButton.click();
    await this.panels.settle();
  }

  async hideDetailsPanel(): Promise<void> {
    await this.awaitToolbarStable();
    await this.hideDetailsButton.click();
    await this.panels.settle();
  }

  /**
   * Presses a folder action: its toolbar button, or, once the card is too narrow for it, its
   * "More actions" item of the same name.
   */
  private async pressFolderAction(button: Locator, label: string): Promise<void> {
    await this.awaitToolbarStable();
    if (await button.isVisible()) {
      await button.click();
      return;
    }
    await this.moreActionsButton.click();
    await this.page.getByRole("menuitem", { name: label, exact: true }).click();
  }

  async openUpload(): Promise<void> {
    await this.pressFolderAction(this.uploadButton, "Upload");
    await expect(this.page.getByRole("dialog").getByText(/^upload$/i)).toBeVisible();
  }

  async openNewFolder(): Promise<void> {
    await this.pressFolderAction(this.newFolderButton, "New folder");
    // Target the heading: "Create Folder" is also the confirm button.
    await expect(
      this.page.getByRole("dialog").getByRole("heading", { name: /^create folder$/i }),
    ).toBeVisible();
  }
}
