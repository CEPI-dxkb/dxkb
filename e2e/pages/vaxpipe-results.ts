import type { Locator, Page } from "@playwright/test";

/** The sign the page puts on a negative ΔREU (U+2212), not a hyphen. */
export const minusSign = "−";

/** A text that matches the whole string, for a name that is also a prefix of another ("Rank 1" and "Rank 10"). */
function exactly(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

/**
 * The results of a delivered Vaxpipe run, on the run page
 * (`VaxpipeRunPage.results`): what stands in for them while GoWe copies the
 * files, the consensus table, the per-branch card with its table and charts,
 * the structure panel, Run facts and Downloads.
 *
 * A branch is named as the page labels it ("ESM", "ProteinMPNN", "Interface
 * design"), a mutation by its label ("N2K") or its rank in its branch. Bars
 * and boxes are found by their `aria-label`: Chromium exposes no
 * `graphics-symbol` role, so `getByRole` cannot see them.
 */
export class VaxpipeResults {
  readonly page: Page;
  readonly consensusTable: Locator;
  /** The consensus table's rows, without its header. */
  readonly consensusRows: Locator;
  readonly tabs: Locator;
  /** The note that the box plot's quartiles were recomputed (the 3ft7 summaries have no Q1 and Q3). */
  readonly recomputedNote: Locator;
  readonly runFacts: Locator;
  /** The Run facts group of the picked mutation; absent while none is picked. */
  readonly selectedFacts: Locator;
  readonly downloads: Locator;
  readonly outputFolderLink: Locator;
  readonly structureCard: Locator;
  readonly molstarContainer: Locator;
  readonly molstarCanvas: Locator;
  /** The run finished and GoWe is still copying its files. */
  readonly uploadingNotice: Locator;
  /** The upload failed, or the run reports a delivery failure. */
  readonly deliveryFailedAlert: Locator;
  /** The manifest says the run has no usable result files. */
  readonly problemsAlert: Locator;
  readonly problemsRefreshButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.consensusTable = page.getByRole("table", {
      name: "Consensus substitutions",
    });
    this.consensusRows = this.bodyRows(this.consensusTable);
    this.tabs = page.getByRole("tablist").getByRole("tab");
    this.recomputedNote = page.getByRole("note").filter({
      hasText: "All quartiles are recomputed from the per-model samples",
    });
    this.runFacts = this.card("Run facts");
    this.selectedFacts = page.getByRole("group", {
      name: "Selected mutation",
    });
    this.downloads = this.card("Downloads");
    this.outputFolderLink = this.downloads.getByRole("link", {
      name: "Output folder",
      exact: true,
    });
    this.structureCard = this.card("Structure");
    this.molstarContainer = page.getByTestId("molstar-container");
    this.molstarCanvas = this.molstarContainer.locator("canvas").first();
    this.uploadingNotice = page.getByRole("status").filter({
      hasText: "Run finished — uploading results to your workspace…",
    });
    this.deliveryFailedAlert = this.alert("Results could not be delivered");
    this.problemsAlert = this.alert(
      "Completed, but GoWe reported no usable result files",
    );
    this.problemsRefreshButton = this.problemsAlert.getByRole("button", {
      name: "Refresh",
    });
  }

  private bodyRows(table: Locator): Locator {
    return table.getByRole("row").filter({ has: this.page.getByRole("cell") });
  }

  /** A card by its heading (Next's route announcer and other alerts are no cards). */
  private card(title: string): Locator {
    return this.page
      .getByRole("heading", { name: title, exact: true })
      .locator("xpath=ancestor::*[@data-slot='card'][1]");
  }

  /** An alert found by its title or text; Next's route announcer is an alert too. */
  alert(text: string | RegExp): Locator {
    return this.page.getByRole("alert").filter({ hasText: text });
  }

  /** The element that scrolls a table sideways when the table is wider than its card. */
  tableScroller(table: Locator): Locator {
    return table.locator("xpath=ancestor::*[@data-slot='table-container'][1]");
  }

  /** The consensus card's one-line summary ("55 distinct substitutions proposed across …"). */
  consensusSummary(text: string): Locator {
    return this.page.getByText(text, { exact: true });
  }

  /** The consensus row of a substitution, by its label. */
  consensusRow(label: string): Locator {
    return this.consensusRows.filter({
      has: this.page.getByText(label, { exact: true }),
    });
  }

  tab(branch: string): Locator {
    return this.page.getByRole("tab", { name: branch, exact: true });
  }

  /** A branch's top-mutations table; only the branch whose tab is shown is in the page. */
  branchTable(branch: string): Locator {
    return this.page.getByRole("table", { name: `Top mutations, ${branch}` });
  }

  branchRows(branch: string): Locator {
    return this.bodyRows(this.branchTable(branch));
  }

  /** The button that picks a mutation, in its table row. */
  mutationButton(branch: string, mutation: string): Locator {
    return this.branchTable(branch).getByRole("button", {
      name: mutation,
      exact: true,
    });
  }

  /** The table row of a mutation, which carries `data-state="selected"` while it is picked. */
  mutationRow(branch: string, mutation: string): Locator {
    return this.branchRows(branch).filter({
      has: this.page.getByRole("button", { name: mutation, exact: true }),
    });
  }

  frequencyChart(branch: string): Locator {
    return this.page.getByRole("group", {
      name: `Mutation frequency, ${branch}`,
    });
  }

  /** The bar of a rank; its name is "Rank 3, I4K, 50 models", with ", selected" appended while picked. */
  bar(branch: string, rank: number): Locator {
    return this.frequencyChart(branch).getByLabel(`Rank ${String(rank)},`);
  }

  boxPlot(branch: string): Locator {
    return this.page.getByRole("group", {
      name: `ΔREU distribution by mutation, ${branch}`,
    });
  }

  /** The box of a rank; its name carries n, median, Q1, Q3, min and max. */
  box(branch: string, rank: number): Locator {
    return this.boxPlot(branch).getByLabel(`Rank ${String(rank)},`);
  }

  /** The value of a fact in a `<dl>` group or card ("Median ΔREU" in the Selected mutation group). */
  fact(scope: Locator, label: string): Locator {
    return scope
      .getByRole("term")
      .filter({ hasText: exactly(label) })
      .locator("xpath=following-sibling::*[1]");
  }

  /** The links of a branch's files on the Downloads card, named as "ESM frequency". */
  downloadLink(branch: string, file: string): Locator {
    return this.downloads.getByRole("link", {
      name: `${branch} ${file}`,
      exact: true,
    });
  }

  /** The list of residues marked on the structure for a branch, as the text alternative of the 3D view. */
  markedResidues(branch: string): Locator {
    return this.page.getByRole("list", { name: `Marked residues, ${branch}` });
  }

  markedEntries(branch: string): Locator {
    return this.markedResidues(branch).getByRole("listitem");
  }
}
