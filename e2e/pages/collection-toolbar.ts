import { expect, type Locator, type Page } from "@playwright/test";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A resource collection's one-row filter toolbar (`role=toolbar` "Filters"),
 * rendered by every collection page. `within` limits it to one region (a
 * tab panel) for a page that shows two toolbars at once.
 */
export class CollectionToolbar {
  constructor(
    readonly page: Page,
    private readonly within?: Locator,
  ) {}

  root(): Locator {
    return (this.within ?? this.page).getByRole("toolbar", {
      name: "Filters",
    });
  }

  keyword(): Locator {
    return this.root().getByRole("searchbox", { name: "Search keywords" });
  }

  async fillKeyword(text: string): Promise<void> {
    await this.keyword().fill(text);
  }

  filtersButton(): Locator {
    return this.root().getByRole("button", {
      name: /^Filters(?:, \d+ active)?$/,
    });
  }

  facetList(): Locator {
    return this.page.getByRole("listbox", { name: "Filters" });
  }

  /** Every filter row in the open Filters menu, favorites first. */
  facetOptions(): Locator {
    return this.facetList().getByRole("option");
  }

  async openFilters(): Promise<void> {
    if (await this.facetList().isVisible()) return;
    await this.filtersButton().click();
    await expect(this.facetList()).toBeVisible();
  }

  async closeFilters(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.facetList()).toHaveCount(0);
  }

  facetOption(label: string): Locator {
    return this.facetList().getByRole("option", {
      name: new RegExp(`^${escapeRegExp(label)}(?::|,|$)`),
    });
  }

  async openFacet(label: string): Promise<void> {
    await this.openFilters();
    const option = this.facetOption(label);
    await option.click();
    await expect(option).toHaveAttribute("aria-selected", "true");
  }

  valueList(label: string): Locator {
    return this.page.getByRole("listbox", { name: `${label} values` });
  }

  /**
   * With `count`, only the option showing exactly that count matches; without
   * it, any count does.
   */
  facetValueOption(label: string, value: string, count?: number): Locator {
    const countPattern =
      count === undefined ? "(?: \\S+)?" : ` ${escapeRegExp(count.toLocaleString("en-US"))}`;
    return this.valueList(label).getByRole("option", {
      name: new RegExp(`^${escapeRegExp(value)}${countPattern}$`),
    });
  }

  favoriteToggle(): Locator {
    return this.page.getByRole("button", { name: /^Favorite(?:d)?$/ });
  }

  async pickFacetValue(label: string, value: string): Promise<void> {
    await this.openFacet(label);
    const option = this.facetValueOption(label, value);
    await option.click();
    await expect(option).toHaveAttribute("aria-selected", "true");
  }

  /**
   * Records every `aria-selected` state a value option shows, sampled each
   * animation frame from now on, so a pick that blinks off for a moment is
   * caught. The returned function stops the sampling and gives the states in
   * order, consecutive repeats collapsed ("missing" while the option is gone).
   */
  async watchValueSelection(
    label: string,
    value: string,
  ): Promise<() => Promise<string[]>> {
    const watcher = await this.page.evaluateHandle(
      ([listLabel, optionValue]) => {
        const states: string[] = [];
        let stopped = false;
        const sample = () => {
          if (stopped) return;
          const list = [
            ...document.querySelectorAll('[role="listbox"]'),
          ].find((element) => element.getAttribute("aria-label") === listLabel);
          const option = [
            ...(list?.querySelectorAll('[role="option"]') ?? []),
          ].find(
            (element) =>
              element.querySelector("span[title]")?.getAttribute("title") ===
              optionValue,
          );
          const state = option?.getAttribute("aria-selected") ?? "missing";
          if (states.at(-1) !== state) states.push(state);
          requestAnimationFrame(sample);
        };
        sample();
        return {
          states,
          stop: () => {
            stopped = true;
          },
        };
      },
      [`${label} values`, value] as const,
    );
    return () =>
      watcher.evaluate((recorded) => {
        recorded.stop();
        return recorded.states;
      });
  }

  /** Every active filter's pill, whichever facet it belongs to. */
  activeFilterPills(): Locator {
    return this.root().getByRole("button", { name: /: .*\. Edit filter$/ });
  }

  /** The "+N" button the pills past the toolbar's width fold into. */
  moreFiltersButton(): Locator {
    return this.root().getByRole("button", {
      name: /^\d+ more filters: .*\. Open in the Filters menu$/,
    });
  }

  /**
   * Records the toolbar's height in every frame from the start of the next page load: call
   * before `goto`, then read `rowHeightsSinceLoad()`. A `requestAnimationFrame` callback
   * reads the layout of the frame about to be painted, so a row that paints on one line and
   * then wraps shows up as two heights. Only changes are kept, and only a drawn toolbar
   * counts: a copy React streams into a hidden staging element measures 0. Stops after 15 s.
   */
  async recordRowHeightsFromLoad(): Promise<void> {
    await this.page.addInitScript(() => {
      const heights: number[] = [];
      Object.assign(window, { e2eToolbarHeights: heights });
      const record = () => {
        const drawn = Array.from(
          document.querySelectorAll('[role="toolbar"][aria-label="Filters"]'),
        )
          .map((bar) => Math.round(bar.getBoundingClientRect().height))
          .filter((height) => height > 0);
        const height = drawn.at(0);
        if (height !== undefined && heights.at(-1) !== height) {
          heights.push(height);
        }
        if (performance.now() < 15_000) requestAnimationFrame(record);
      };
      requestAnimationFrame(record);
    });
  }

  /** The toolbar heights `recordRowHeightsFromLoad` saw, in order. */
  async rowHeightsSinceLoad(): Promise<number[]> {
    return this.page.evaluate(
      () =>
        (window as unknown as { e2eToolbarHeights?: number[] })
          .e2eToolbarHeights ?? [],
    );
  }

  /** The toolbar's height now, rounded as `recordRowHeightsFromLoad` rounds. */
  async currentRowHeight(): Promise<number> {
    return this.root().evaluate((bar) =>
      Math.round(bar.getBoundingClientRect().height),
    );
  }

  /**
   * Whether the "+N" button lies wholly inside the pill track, which clips its content
   * (`overflow-hidden`). The track has no role, so it is the button's parent element.
   */
  async moreFiltersButtonFits(): Promise<boolean> {
    return this.moreFiltersButton().evaluate((button) => {
      const track = button.parentElement?.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      return (
        track !== undefined &&
        box.left >= track.left - 0.5 &&
        box.right <= track.right + 0.5
      );
    });
  }

  activeFilterPill(label: string): Locator {
    return this.root().getByRole("button", {
      name: new RegExp(`^${escapeRegExp(label)}: .*\\. Edit filter$`),
    });
  }

  async clearFilter(label: string): Promise<void> {
    await this.root()
      .getByRole("button", { name: `Clear ${label} filter`, exact: true })
      .click();
  }

  /** The chip for a hand-written `rql`; it opens a popover with the query. */
  advancedQueryChip(): Locator {
    return this.root().getByRole("button", {
      name: "Advanced query. Show details",
      exact: true,
    });
  }

  /** Filtered by text: Next's route announcer is an alert too. */
  facetError(): Locator {
    return this.root()
      .getByRole("alert")
      .filter({ hasText: "Could not load filter values" });
  }

  async retryFacets(): Promise<void> {
    await this.root().getByRole("button", { name: "Retry", exact: true }).click();
  }

  columnsButton(): Locator {
    return this.root().getByRole("button", { name: /^Columns \d+\/\d+ shown/ });
  }

  /**
   * The Columns button's popover. Named "Columns and density" where the table
   * takes a row density (every collection), "Columns" where it does not.
   */
  columnsPanel(): Locator {
    return this.page.getByRole("dialog", {
      name: /^Columns(?: and density)?$/,
    });
  }

  columnList(): Locator {
    return this.page.getByRole("listbox", { name: "Columns" });
  }

  /** A row density button in the Columns popover; the pressed one is current. */
  densityButton(density: "Compact" | "Comfortable"): Locator {
    return this.columnsPanel()
      .getByRole("group", { name: "Row density" })
      .getByRole("button", { name: density, exact: true });
  }

  /** Opens the Columns popover if needed and picks a row density. */
  async setDensity(density: "Compact" | "Comfortable"): Promise<void> {
    await this.openColumnsIfClosed();
    await this.densityButton(density).click();
    await expect(this.densityButton(density)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }

  async openColumns(): Promise<void> {
    await this.columnsButton().click();
    await expect(this.columnList()).toBeVisible();
  }

  async closeColumns(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.columnList()).toHaveCount(0);
  }

  columnOption(label: string): Locator {
    return this.columnList().getByRole("option", {
      name: new RegExp(`^${escapeRegExp(label)}, (?:shown|hidden)`),
    });
  }

  async toggleColumn(label: string): Promise<void> {
    await this.openColumnsIfClosed();
    await this.columnOption(label).click();
  }

  private async openColumnsIfClosed(): Promise<void> {
    if (await this.columnList().isVisible()) return;
    await this.openColumns();
  }
}
