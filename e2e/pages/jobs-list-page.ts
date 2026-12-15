import { expect, type Page, type Locator } from "@playwright/test";

import { expectUrlParams } from "../support/url-params";
import { ActionRail } from "./action-rail";
import { ErrorAlert } from "./error-alert";
import { PanelSplit } from "./panel-split";

/**
 * Page object for the `/jobs` list; rows are matched by `job.id`, which
 * renders verbatim in the id column.
 */
export class JobsListPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly searchInput: Locator;
  readonly panels: PanelSplit;
  /** The details panel stacked under the list below `md` (its own panel id, so its split is never saved). */
  readonly stackedDetailsPanel: Locator;
  /** The table card's one-line toolbar (`GridToolbar`), whose height the details panel must not change. */
  readonly toolbar: Locator;
  /** The action rail and its collapsible details panel (`ActionPanelShell`). */
  readonly rail: ActionRail;
  readonly loadError: ErrorAlert;
  readonly statusPillUnavailable: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", { level: 1, name: /^jobs$/i });
    this.loadError = new ErrorAlert(page, "Could not load jobs");
    this.statusPillUnavailable = page.getByRole("button", {
      name: "Job status unavailable",
    });
    this.searchInput = page.getByRole("searchbox", { name: "Search jobs" });
    this.panels = new PanelSplit(page);
    this.stackedDetailsPanel = page.locator(
      '[data-panel][id="jobs-details-stacked"]',
    );
    this.rail = new ActionRail(page);
    this.toolbar = page.locator('[data-grid-card] [data-slot="grid-toolbar"]');
  }

  async goto(query = ""): Promise<void> {
    await this.page.goto(`/jobs${query}`);
    await expect(this.heading).toBeVisible();
  }

  /** The label above the title in the page header (`PageHeader`'s `entityType`). */
  headerLabel(): Locator {
    return this.page
      .getByRole("main")
      .locator("header")
      .filter({ has: this.heading })
      .getByRole("paragraph");
  }

  /** The open details panel's heading (`PanelBand`'s h2), which a toggle-open focuses. */
  panelHeading(): Locator {
    return this.rail.body().getByRole("heading", { level: 2 });
  }

  /** The table's scroll region: a Tab stop whose keys move the cursor and the selection. */
  listRegion(): Locator {
    return this.page.getByRole("region", { name: "Jobs list", exact: true });
  }

  rowById(jobId: string): Locator {
    return this.page.getByRole("row").filter({
      has: this.page.getByRole("cell", { name: jobId, exact: true }),
    });
  }

  /** The row's status cell, named by the status label it shows ("Running"). */
  statusCell(jobId: string, label: string): Locator {
    return this.rowById(jobId).getByRole("cell", { name: label, exact: true });
  }

  async waitForRows(): Promise<void> {
    // Skeleton and empty rows are server-rendered, so this can pass before
    // hydration; use waitForJob first.
    await expect(this.page.locator("tbody tr").first()).toBeVisible();
  }

  /**
   * Jobs load client-side, so a real row proves hydration; a click made
   * earlier is lost.
   */
  async waitForJob(jobId: string): Promise<void> {
    await expect(this.rowById(jobId)).toBeVisible();
  }

  async selectJob(jobId: string): Promise<void> {
    await this.rowById(jobId).click();
  }

  /** Double-clicks the row, which opens the job (`/jobs/<id>` or its output folder). */
  async openJob(jobId: string): Promise<void> {
    await this.rowById(jobId).dblclick();
  }

  /** The Filters menu's trigger, named "Filters" or "Filters, N active". */
  filtersButton(): Locator {
    return this.page.getByRole("button", { name: /^Filters(, \d+ active)?$/ });
  }

  /**
   * A group in the open Filters menu's Status list ("Completed"); its
   * `aria-selected` says whether the group is in the filter.
   */
  statusOption(label: string): Locator {
    return this.page
      .getByRole("listbox", { name: "Status values" })
      .getByRole("option", { name: new RegExp(`^${label}\\b`) });
  }

  /**
   * Opens Filters on its Status list, which the menu shows unless another
   * filter already has a pick.
   */
  private async openStatusFilter(): Promise<void> {
    await this.filtersButton().click();
    await this.page
      .getByRole("listbox", { name: "Filters" })
      .getByRole("option", { name: /^Status/ })
      .click();
  }

  private async closeFilters(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(
      this.page.getByRole("listbox", { name: "Filters" }),
    ).toBeHidden();
  }

  /** Toggles one status group in or out of the filter, then closes the menu. */
  async filterByStatus(label: string): Promise<void> {
    await this.openStatusFilter();
    await this.statusOption(label).click();
    await this.closeFilters();
  }

  /**
   * A footer status chip, by its group ("Running"). It is named by its count and group ("1 running"), and
   * `aria-pressed` says whether the group is in the filter.
   */
  statusChip(label: string): Locator {
    return this.page
      .getByRole("group", { name: "Job status", exact: true })
      .getByRole("button", { name: new RegExp(`^[\\d,]+ ${label}$`, "i") });
  }

  /** The footer's Updated button ("Updated <time>. Refresh now"): a press re-reads the list and the Vaxpipe runs. */
  updatedButton(): Locator {
    return this.page.getByRole("button", { name: /^Updated .*Refresh now$/ });
  }

  /** The toolbar's Archived switch, which adds archived jobs to the list (`archived=true`). */
  archivedSwitch(): Locator {
    return this.page.getByRole("switch", { name: "Archived", exact: true });
  }

  /**
   * Polls until the address's whole query string is `search` ("?status=running&status=failed"): the
   * Status filter writes one `status` key per group, in a fixed order, which a single-value read misses.
   */
  async expectQuery(search: string): Promise<void> {
    await expect.poll(() => new URL(this.page.url()).search).toBe(search);
  }

  /**
   * Records the body of every list read (`enumerate-tasks-filtered`) from now on, in order, so a spec can
   * check what the filters sent the server: `statuses` holds the Status groups, absent for every status.
   */
  recordListReads(): { statuses?: string[] }[] {
    const bodies: { statuses?: string[] }[] = [];
    this.page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname ===
          "/api/services/app-service/jobs/enumerate-tasks-filtered"
      ) {
        bodies.push(request.postDataJSON() as { statuses?: string[] });
      }
    });
    return bodies;
  }

  async search(term: string): Promise<void> {
    await this.searchInput.fill(term);
  }

  async expectUrlParams(
    expected: Record<string, string | null>,
  ): Promise<void> {
    await expectUrlParams(this.page, expected);
  }

  /** The status groups the filter holds (none for every status), read from the open menu. */
  async expectStatuses(labels: readonly string[]): Promise<void> {
    await this.openStatusFilter();
    for (const label of ["Queued", "Running", "Completed", "Failed"]) {
      await expect(this.statusOption(label)).toHaveAttribute(
        "aria-selected",
        String(labels.includes(label)),
      );
    }
    await this.closeFilters();
  }

  async expectSearch(term: string): Promise<void> {
    await expect(this.searchInput).toHaveValue(term);
  }

  async expectDateFilter(label: string): Promise<void> {
    await expect(
      this.page.getByRole("button", { name: label, exact: true }),
    ).toBeVisible();
  }

  private sortButton(label: string): Locator {
    return this.page.getByRole("button", {
      name: `Sort by ${label}`,
      exact: true,
    });
  }

  async sortBy(label: string): Promise<void> {
    await this.sortButton(label).click();
  }

  /** The `aria-sort` of the column header that holds the sort button. */
  async sortState(label: string): Promise<"ascending" | "descending" | "none"> {
    const state = await this.page
      .getByRole("columnheader")
      .filter({ has: this.sortButton(label) })
      .getAttribute("aria-sort");
    if (state === "ascending" || state === "descending" || state === "none") {
      return state;
    }
    // A sortable header without the attribute must fail loudly, not read as "unsorted".
    throw new Error(
      `The "${label}" column header has aria-sort="${String(state)}"`,
    );
  }

  async expectSort(
    label: string,
    state: "ascending" | "descending" | "none",
  ): Promise<void> {
    await expect.poll(() => this.sortState(label)).toBe(state);
  }

  /**
   * The menu link uses the client router, so Back afterwards is a popstate.
   * The menu opens in a portal, scoped via the trigger's `aria-controls`.
   */
  async openWorkspaceHomeFromNavbar(): Promise<void> {
    const trigger = this.page
      .getByRole("banner")
      .getByRole("button", { name: "Workspace", exact: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-controls", /\S/);
    const menuId = (await trigger.getAttribute("aria-controls")) ?? "";
    await this.page
      .locator(`[id="${menuId}"]`)
      .getByRole("link", { name: "Home", exact: true })
      .click();
  }

  /**
   * A rail tile, by its sentence-case label ("View", "Show folder"). Kill,
   * which counts the jobs it would stop, is named "Kill (2 selected)" while it
   * can run.
   */
  actionButton(name: string): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  /** The row's checkbox, which toggles the job (Shift adds the range from the last one picked). */
  rowCheckbox(jobId: string): Locator {
    return this.page.getByRole("checkbox", {
      name: `Select row ${jobId}`,
      exact: true,
    });
  }

  /** The rail's Kill tile while it can run, named by the jobs it would stop ("Kill (2 selected)"). */
  killTile(): Locator {
    return this.page.getByRole("button", { name: /^Kill \([\d,]+ selected\)$/ });
  }

  /** The rail's Kill tile in any state: disabled it is named "Kill", so it matches by prefix. */
  killTileAnyState(): Locator {
    return this.page.getByRole("button", { name: /^Kill/ });
  }

  /** The dialog Kill opens, which asks before any job is stopped ("Kill this job?"). */
  killDialog(): Locator {
    return this.page.getByRole("alertdialog");
  }

  /** Presses Kill on the rail, then confirms it in the dialog that asks first. */
  async killSelected(): Promise<void> {
    await this.killTile().click();
    await this.killDialog()
      .getByRole("button", { name: "Kill", exact: true })
      .click();
  }

  /**
   * Named "Resize <label> column" to tell it apart from the panel separator.
   */
  private columnResizeHandle(label: string): Locator {
    return this.page.getByRole("separator", {
      name: `Resize ${label} column`,
      exact: true,
    });
  }

  private columnHeader(label: string): Locator {
    return this.page
      .getByRole("columnheader")
      .filter({ has: this.columnResizeHandle(label) });
  }

  async columnWidth(label: string): Promise<number> {
    const box = await this.columnHeader(label).boundingBox();
    return Math.round(box?.width ?? 0);
  }

  async columnLeft(label: string): Promise<number> {
    const box = await this.columnHeader(label).boundingBox();
    if (!box) throw new Error(`${label} column header not rendered`);
    return box.x;
  }

  async columnSetting(label: string): Promise<number> {
    return Number(
      await this.columnResizeHandle(label).getAttribute("aria-valuenow"),
    );
  }

  async dragColumnHandle(label: string, deltaX: number): Promise<void> {
    const box = await this.columnResizeHandle(label).boundingBox();
    if (!box) throw new Error(`resize handle for ${label} not rendered`);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + deltaX, y, { steps: 8 });
    await this.page.mouse.up();
  }

  /**
   * Polls: a saved width is read after hydration; a pixel of rounding is
   * tolerated, more is a reset.
   */
  async expectColumnWidth(label: string, expected: number): Promise<void> {
    await expect
      .poll(async () => Math.abs((await this.columnWidth(label)) - expected))
      .toBeLessThanOrEqual(2);
  }
}
