import { expect, type Locator, type Page } from "@playwright/test";

import { encodeQueryComponent } from "@/lib/url";

import { ActionRail } from "./action-rail";
import { CollectionToolbar } from "./collection-toolbar";
import { ErrorAlert } from "./error-alert";
import { expectHydrated } from "./hydration";
import { ViewNavRail } from "./view-nav-rail";

/** A table cell's computed padding (top, right, bottom, left) and horizontal overflow. */
export interface CellStyles {
  padding: string[];
  overflowX: string;
}

/** The computed overflow of a linked-values cell's link strip. */
export interface LinkStripStyles {
  overflowX: string;
  scrollbarWidth: string;
}

export class TaxonPage {
  readonly page: Page;
  readonly viewNav: ViewNavRail;
  readonly toolbar: CollectionToolbar;
  readonly rail: ActionRail;
  readonly taxonomyLinks: Locator;

  constructor(page: Page) {
    this.page = page;
    this.viewNav = new ViewNavRail(page);
    this.toolbar = new CollectionToolbar(page);
    this.rail = new ActionRail(page);
    // The stat tiles' links are `prefetch={false}`: a prefetch-settle helper
    // waits for an `_rsc` request per link it is given, which they never send.
    this.taxonomyLinks = page.locator(
      'a[href^="/taxonomy/"]:not([data-slot="stat-tile-link"])',
    );
  }

  async goto(taxonId: string, tab?: string): Promise<void> {
    if (tab === undefined) {
      await this.page.goto(`/taxonomy/${taxonId}`);
      return;
    }
    await this.page.goto(`/taxonomy/${taxonId}?tab=${tab}`);
    await expect(this.page).toHaveURL(new RegExp(`tab=${tab}`));
  }

  /**
   * Opens the Sequences tab, with its keyword filter in the URL when given
   * (a nested table's params carry its `sequences.` key).
   */
  async gotoSequences(taxonId: string, keyword?: string): Promise<void> {
    if (keyword === undefined) {
      await this.goto(taxonId, "sequences");
      return;
    }
    await this.page.goto(
      `/taxonomy/${taxonId}?tab=sequences&sequences.keyword=${encodeQueryComponent(keyword)}`,
    );
    await expect(this.page).toHaveURL(/tab=sequences/);
  }

  unavailable(taxonId: string): ErrorAlert {
    return new ErrorAlert(this.page, `Taxon ${taxonId} could not be loaded`);
  }

  /** The Sequences tab's error when its rows could not be loaded. */
  get sequencesLoadError(): ErrorAlert {
    return new ErrorAlert(this.page, /Could not load sequences/);
  }

  /** A Sequences table row's selection checkbox (its name carries the sequence id). */
  sequenceRowCheckbox(sequenceId: string): Locator {
    return this.page.getByRole("checkbox", { name: `Select row ${sequenceId}` });
  }

  /** A view tab's button, in the view rail: the action rail repeats some names ("Genomes", "Serology"). */
  tabButton(name: string): Locator {
    return this.viewNav.tab(name);
  }

  /** The Metadata Distributions section's "Charts N/M" dropdown. Its name carries the count and ", customised" once a chart is hidden; the disabled "Charts" stand-in drawn while its chunk loads has no count, so this never matches it. */
  get chartsMenu(): Locator {
    return this.page.getByRole("button", { name: /^Charts \d+\/\d+ shown/ });
  }

  /**
   * A Metadata Distributions chart by title: a donut with linked slices is a
   * group (an img's children are presentational), one without links is an img,
   * as `OrganismLandingPage.expectDonut` locates them. Role queries skip
   * React's hidden `S:n` staging copy.
   */
  metadataChart(title: string): Locator {
    const name = `${title} distribution`;
    const section = this.page.getByTestId("metadata-distributions");
    return section
      .getByRole("group", { name })
      .or(section.getByRole("img", { name }));
  }

  /**
   * The Geographic Distribution card: the card around the map's visible h2.
   * Starting from the heading's role query skips React's hidden `S:n` staging
   * copy, which a CSS or test-id locator for the card can also match, and the
   * nearest card keeps out the layout sections that contain it.
   */
  get geoMapCard(): Locator {
    return this.page
      .getByRole("heading", { level: 2, name: "Geographic Distribution" })
      .locator("xpath=ancestor::*[@data-slot='card'][1]");
  }

  /** The choropleth map inside the Geographic Distribution card. */
  get geoMap(): Locator {
    return this.geoMapCard.getByRole("img", { name: "Genome distribution map" });
  }

  /** Sets one chart's checkbox in the Charts menu, then closes the menu. */
  async setChartShown(title: string, shown: boolean): Promise<void> {
    // A server-rendered button clicked before React attaches its handler loses the click.
    await expectHydrated(this.chartsMenu, "onClick", "charts menu hydrated");
    await this.chartsMenu.click();
    const item = this.page.getByRole("menuitemcheckbox", {
      name: title,
      exact: true,
    });
    await expect(item).toBeVisible();
    if ((await item.getAttribute("aria-checked")) !== String(shown)) {
      await item.click();
    }
    await this.page.keyboard.press("Escape");
    await expect(item).toBeHidden();
  }

  /** Opens the Charts menu and picks "Show all charts". */
  async showAllCharts(): Promise<void> {
    await expectHydrated(this.chartsMenu, "onClick", "charts menu hydrated");
    await this.chartsMenu.click();
    await this.page.getByRole("menuitem", { name: "Show all charts" }).click();
  }

  resultsSummary(text: string): Locator {
    return this.page.getByText(text);
  }

  rowCell(text: string): Locator {
    return this.page.getByText(text);
  }

  /** A results table's body cell whose whole text is `text`, by role (which skips React's hidden `S:n` copy). */
  bodyCell(text: string): Locator {
    return this.page.getByRole("cell", { name: text, exact: true });
  }

  /** The table cell that holds `content` (a row's selection checkbox, a link in a linked-values cell). */
  cellWith(content: Locator): Locator {
    return this.page.getByRole("cell").filter({ has: content });
  }

  /** A cell's computed padding (top, right, bottom, left) and horizontal overflow. */
  async cellStyles(cell: Locator): Promise<CellStyles> {
    return cell.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        padding: [
          style.paddingTop,
          style.paddingRight,
          style.paddingBottom,
          style.paddingLeft,
        ],
        overflowX: style.overflowX,
      };
    });
  }

  /**
   * The computed overflow of the strip that lays out a linked-values cell's links side by side: the link's parent,
   * which has no role of its own.
   */
  async linkStripStyles(link: Locator): Promise<LinkStripStyles> {
    return link.evaluate((element) => {
      const strip = element.parentElement;
      if (!strip) throw new Error("Expected the link to sit in a strip");
      const style = getComputedStyle(strip);
      return {
        overflowX: style.overflowX,
        scrollbarWidth: style.scrollbarWidth,
      };
    });
  }

  async selectAllRowsOnPage(): Promise<void> {
    await this.page
      .getByRole("checkbox", { name: /select all rows on this page/i })
      .click();
  }

  async openAssociatedGenomes(): Promise<void> {
    await this.rail.tile("Genomes").click();
  }
}
