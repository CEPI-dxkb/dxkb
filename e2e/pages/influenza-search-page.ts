import { expect, type Locator, type Page } from "@playwright/test";

import { influenzaListRowIds } from "../fixtures/overrides";
import { expectHydrated } from "./hydration";

/** The form's path, and the legacy page's, which redirects to it. */
export const influenzaSearchPath = "/advanced-search/influenza";
const legacyInfluenzaSearchPath = "/searches/InfluenzaSearch";

/** The `fluSearch` payload of a legacy page v1 bookmark. */
export const ticketFluSearch = {
  version: 1,
  dataType: "genome",
  virusTypes: ["A"],
  fields: {
    excludeDeprecated: true,
    collectionDateFrom: "2024-01-01",
    collectionDateTo: "2026-12-31",
    completeGenome: true,
    fullSubtype: ["H5N1"],
  },
  accessions: "",
  advanced: [],
  showAdvanced: false,
} as const;

/** The `fluSearch` hash payload as the form writes it (flags are written only when on). */
export interface FluHashPayload {
  version: number;
  dataType: string;
  virusTypes: string[];
  fields: Record<string, unknown>;
  accessions: string;
  advanced: unknown[];
  showAdvanced: boolean;
}

/**
 * The Influenza Search form (`/advanced-search/influenza`). The form restores a
 * `#fluSearch=` bookmark one effect tick after it hydrates, so a spec that
 * opens a bookmark waits for a restored value (`toHaveValue`, `toBeChecked`),
 * never for a control to exist.
 */
export class InfluenzaSearchPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly searchButton: Locator;
  readonly collectedFrom: Locator;
  readonly collectedTo: Locator;
  readonly strainName: Locator;
  readonly completeGenome: Locator;
  readonly excludeDeprecated: Locator;
  readonly hostGroup: Locator;
  readonly host: Locator;
  readonly continent: Locator;
  readonly country: Locator;
  readonly fullSubtype: Locator;
  /** The open option list of whichever select is open. */
  readonly optionList: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", {
      level: 1,
      name: "Search Influenza Data",
    });
    // The navbar has a Search button of its own.
    const main = page.getByRole("main");
    this.searchButton = main.getByRole("button", { name: "Search", exact: true });
    this.collectedFrom = page.getByRole("textbox", { name: "Collected From", exact: true });
    this.collectedTo = page.getByRole("textbox", { name: "Collected To", exact: true });
    this.strainName = page.getByRole("textbox", { name: "Strain Name", exact: true });
    this.completeGenome = page.getByRole("checkbox", {
      name: "Complete genome only",
    });
    this.excludeDeprecated = page.getByRole("checkbox", {
      name: "Exclude deprecated",
    });
    this.hostGroup = page.getByRole("combobox", { name: "Host Group", exact: true });
    this.host = page.getByRole("combobox", {
      name: "Host (select up to 5)",
      exact: true,
    });
    this.continent = page.getByRole("combobox", {
      name: "Continent",
      exact: true,
    });
    this.country = page.getByRole("combobox", {
      name: "Country (select up to 5)",
      exact: true,
    });
    this.fullSubtype = page.getByRole("combobox", {
      name: "Full subtype (select up to 5)",
      exact: true,
    });
    this.optionList = page.getByRole("listbox");
  }

  /** Opens the form and waits until its chips answer a click (a click before hydration is lost). */
  async goto(): Promise<void> {
    await this.page.goto(influenzaSearchPath);
    await this.expectReady();
  }

  /** Opens the legacy page's address with `hash` (`#fluSearch=...`), which redirects here. */
  async gotoLegacy(hash: string): Promise<void> {
    await this.page.goto(`${legacyInfluenzaSearchPath}${hash}`);
    await this.expectReady();
  }

  async expectReady(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expectHydrated(
      this.presetGroup().getByRole("button"),
      "onClick",
      "Influenza Search preset chips never hydrated",
    );
  }

  /** Opens a date field's calendar, which loads on first open, and picks the day whose name matches. */
  async pickCalendarDay(field: string, day: RegExp): Promise<void> {
    await this.page.getByRole("button", { name: `Pick ${field} date` }).click();
    await this.page.getByRole("dialog").getByRole("button", { name: day }).click();
  }

  private presetGroup(): Locator {
    return this.page.getByRole("group", { name: "Presets" });
  }

  presetChip(name: string): Locator {
    return this.presetGroup().getByRole("button", { name, exact: true });
  }

  /** A Data Type chip: exactly one is checked, so the row is a radio group. */
  dataTypeChip(name: string): Locator {
    return this.page
      .getByRole("radiogroup", { name: "Data Type" })
      .getByRole("radio", { name, exact: true });
  }

  async choosePreset(name: string): Promise<void> {
    await this.presetChip(name).click();
    await expect(this.presetChip(name)).toHaveAttribute("aria-pressed", "true");
  }

  async chooseDataType(name: string): Promise<void> {
    await this.dataTypeChip(name).click();
    await expect(this.dataTypeChip(name)).toHaveAttribute(
      "aria-checked",
      "true",
    );
  }

  /** The info button beside a field's label (`Host help`), a tab stop. */
  helpButton(label: string): Locator {
    return this.page.getByRole("button", {
      name: `${label} help`,
      exact: true,
    });
  }

  /** The chip that removes `value` from a multi-select. */
  removeChip(value: string): Locator {
    return this.page.getByRole("button", { name: `Remove ${value}` });
  }

  /**
   * Types into a select and picks `option`. A multi-select keeps its list open (typed text stays selected, so `fill` replaces it on the next pick), and Base UI hides the rest of the page from assistive tech meanwhile, so call `closeList()` before moving on or querying by role.
   */
  async pickOption(input: Locator, text: string, option: string): Promise<void> {
    await input.click();
    await input.fill(text);
    await this.optionList
      .getByRole("option", { name: option, exact: false })
      .first()
      .click();
  }

  /** Closes the open option list with Escape, the focus staying in its box. */
  async closeList(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.optionList).toBeHidden();
  }

  async search(): Promise<void> {
    await this.searchButton.click();
  }

  /**
   * Waits for the genome or feature list the search opened and returns its decoded `rql`, read from the address (readable, `eq(subtype,H5N1)`), not the form. It also waits for the first row, so no read is still in flight when the test ends and its teardown drops the mocks.
   */
  async expectListRql(list: "genome" | "feature" = "genome"): Promise<string> {
    await this.page.waitForURL(list === "genome" ? /\/genome\?rql=/ : /\/feature\?rql=/);
    const rql = new URL(this.page.url()).searchParams.get("rql");
    expect(rql, "the list address carries an rql").not.toBeNull();
    await expect(
      this.page.getByRole("row", {
        name: `Select row ${influenzaListRowIds[list]}`,
      }),
    ).toBeVisible();
    return rql ?? "";
  }

  /**
   * The `fluSearch` payload and the other params of the address hash, read
   * from the browser (a `replaceState` write does not navigate).
   */
  async hashParams(): Promise<{
    fluSearch: FluHashPayload | null;
    others: string[];
  }> {
    const hash = await this.page.evaluate(() => window.location.hash);
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const raw = params.get("fluSearch");
    params.delete("fluSearch");
    return {
      fluSearch: raw === null ? null : (JSON.parse(raw) as FluHashPayload),
      others: [...params.keys()],
    };
  }
}
