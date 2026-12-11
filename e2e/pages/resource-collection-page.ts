import { expect, type Page } from "@playwright/test";
import { ActionRail } from "./action-rail";
import { CollectionToolbar } from "./collection-toolbar";
import { FastaViewerDialogPage } from "./fasta-viewer-dialog";

/** A count as the app writes it (`formatInteger`): "401", "4,434,422". */
function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

export class ResourceCollectionPage {
  readonly toolbar: CollectionToolbar;
  readonly rail: ActionRail;

  constructor(
    readonly page: Page,
    readonly route: string,
    readonly resource: string,
    readonly selectedId: string,
    readonly detailText: string,
  ) {
    this.toolbar = new CollectionToolbar(page);
    this.rail = new ActionRail(page);
  }

  async goto(keyword: string) {
    await this.gotoQuery(`keyword=${encodeURIComponent(keyword)}`);
  }

  /** Opens the collection at a raw query string (`rql=...`), as a shared link carries it. */
  async gotoQuery(query: string) {
    await this.page.goto(`/${this.route}?${query}`);
    await expect(
      this.page.getByRole("checkbox", { name: `Select row ${this.selectedId}` }),
    ).toBeVisible();
  }

  async selectRow() {
    await this.page
      .getByRole("checkbox", { name: `Select row ${this.selectedId}` })
      .check();
    await this.expectSelectionPreserved();
  }

  async goToPage(pageNumber: number) {
    await this.page
      .getByRole("navigation", { name: `${this.resource} results pagination` })
      .getByRole("button", { name: String(pageNumber), exact: true })
      .click();
    if (pageNumber === 1) {
      await expect(this.page).not.toHaveURL(/[?&]page=/);
    } else {
      await expect(this.page).toHaveURL(
        new RegExp(`[?&]page=${String(pageNumber)}(?:&|$)`),
      );
    }
  }

  async expectSelectionPreserved() {
    await expect(this.selectionCount(1)).toBeVisible();
    await expect(this.rail.toggle()).toHaveAccessibleName("Hide details panel");
    await expect(this.page.getByText(this.detailText, { exact: true }).first()).toBeVisible();
  }

  rowCheckbox(id: string) {
    return this.page.getByRole("checkbox", { name: `Select row ${id}` });
  }

  /** The results row whose select checkbox is named for `id`. */
  row(id: string) {
    return this.tableRegion()
      .getByRole("row")
      .filter({
        has: this.page.getByRole("checkbox", {
          name: `Select row ${id}`,
          exact: true,
        }),
      });
  }

  /** The footer's count of selected rows ("1 selected"). */
  selectionCount(count: number) {
    return this.page.getByText(`${formatCount(count)} selected`, {
      exact: true,
    });
  }

  /**
   * Found by position: its name follows what a click would do ("Select all
   * rows on this page", ...).
   */
  headerCheckbox() {
    return this.page.getByRole("columnheader").getByRole("checkbox");
  }

  tableRegion() {
    return this.page.getByRole("region", { name: /results table$/ });
  }

  rowSkeletons() {
    return this.tableRegion().locator('tbody [data-slot="skeleton"]');
  }

  selectionCellSkeleton() {
    return this.tableRegion()
      .locator("tbody tr")
      .first()
      .locator("td")
      .first()
      .locator('[data-slot="skeleton"]');
  }

  pager() {
    return this.page.getByRole("navigation", {
      name: `${this.resource} results pagination`,
    });
  }

  resultRange(first: number, last: number, total: number) {
    return this.page.getByText(
      `Showing ${String(first)}-${String(last)} of ${String(total)} results`,
    );
  }

  /**
   * The footer's offer to select every result, beside the selection count once
   * the whole page is selected and more results exist ("Select all 401
   * results").
   */
  selectAllResultsButton(total: number) {
    return this.page.getByRole("button", {
      name: `Select all ${formatCount(total)} results`,
      exact: true,
    });
  }

  /** Takes the footer's offer; the whole page must be selected first. */
  async selectAllResults(total: number) {
    await this.selectAllResultsButton(total).click();
    await expect(this.allResultsSelectedCount(total)).toBeVisible();
  }

  /**
   * The footer's read-out while every result is selected ("All 401
   * selected"). The header checkbox draws no caption of its own here, so the
   * text is the footer's alone.
   */
  allResultsSelectedCount(total: number) {
    return this.page.getByText(`All ${formatCount(total)} selected`, {
      exact: true,
    });
  }

  /**
   * The keyboard cursor's row: the arrows move it, Space toggles it and Enter
   * opens it in the detail panel. The cursor has no ARIA state of its own
   * (focus stays on the scroll region, and the cursor is not the selection),
   * so it is found by the `data-active` attribute `gridRowAttributes` sets on
   * it, which the cursor marker is drawn from.
   */
  cursorRow() {
    return this.tableRegion().locator('tbody tr[data-active="true"]');
  }

  /** The open detail panel's body (the rail's `body()`). */
  detailPanel() {
    return this.rail.body();
  }

  /** The title heading of the detail panel's band: the record's name or ID. */
  panelHeading(name: string) {
    return this.detailPanel().getByRole("heading", {
      level: 3,
      name,
      exact: true,
    });
  }

  actionDialog(name: string) {
    return this.page.getByRole("dialog", { name });
  }

  /**
   * Opens `tile`'s dialog, closes it with Escape and checks focus is back on
   * the tile (Group and Services are blocked while IDs resolve, and stay
   * focusable meanwhile).
   */
  async expectEscapeReturnsFocusToTile(tile: string, dialog: string) {
    await this.rail.tile(tile).click();
    const opened = this.actionDialog(dialog);
    await expect(opened).toBeVisible();
    await this.page.keyboard.press("Escape");
    await expect(opened).toBeHidden();
    await expect(this.rail.tile(tile)).toBeFocused();
  }

  /** The rail's FASTA tile: enabled on a Feature table, "Coming soon" elsewhere. */
  fastaTile() {
    return this.rail.tile("FASTA");
  }

  /** The viewer the FASTA tile opens, found by (part of) its title. */
  fastaViewer(name: string | RegExp) {
    return new FastaViewerDialogPage(this.page, name);
  }

  downloadPanel() {
    return this.page
      .getByRole("dialog")
      .filter({ has: this.page.getByRole("radiogroup", { name: "Rows to download" }) });
  }

  async openDownload() {
    await this.rail.downloadTile().click();
    await expect(this.downloadPanel()).toBeVisible();
  }

  downloadScope(scope: "Selected" | "All") {
    return this.downloadPanel().getByRole("radio", {
      name: new RegExp(`^${scope}`),
    });
  }

  /** A disabled row's name continues with its reason, so match on the start. */
  downloadFormat(label: string) {
    return this.downloadPanel().getByRole("button", {
      name: new RegExp(`^${label}`),
    });
  }

  async expectSelectedRowChecked() {
    await expect(
      this.page.getByRole("checkbox", { name: `Select row ${this.selectedId}` }),
    ).toBeChecked();
  }
}
