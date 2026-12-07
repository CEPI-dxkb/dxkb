import { type Locator, type Page } from "@playwright/test";

/**
 * The FASTA viewer dialog (`FastaViewerDialog`), found by its title: "Protein
 * FASTA" on the Feature page, "FASTA of 2 selected Features" from a table's
 * FASTA tile. A string `name` matches as a substring.
 */
export class FastaViewerDialogPage {
  readonly dialog: Locator;

  constructor(
    readonly page: Page,
    name: string | RegExp,
  ) {
    this.dialog = page.getByRole("dialog", { name });
  }

  /** The text on show; its name follows the type being viewed. */
  sequence(type: "DNA" | "Protein"): Locator {
    return this.dialog.getByRole("region", { name: `${type} FASTA sequence` });
  }

  /** Present only when the dialog offers a choice of types (the table's tile). */
  typeTab(type: "DNA" | "Protein"): Locator {
    return this.dialog.getByRole("tab", { name: type, exact: true });
  }

  copyButton(): Locator {
    return this.dialog.getByRole("button", { name: "Copy", exact: true });
  }

  downloadButton(): Locator {
    return this.dialog.getByRole("button", { name: "Download", exact: true });
  }
}
