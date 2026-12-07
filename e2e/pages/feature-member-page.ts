import { expect, type Locator, type Page } from "@playwright/test";
import { FastaViewerDialogPage } from "./fasta-viewer-dialog";
import { expectHydrated } from "./hydration";

/** A Feature page (`/feature/<id>`) and the FASTA buttons in its header. */
export class FeatureMemberPage {
  constructor(readonly page: Page) {}

  async goto(featureId: string): Promise<void> {
    await this.page.goto(`/feature/${encodeURIComponent(featureId)}`);
    await expect(this.page.getByRole("heading", { level: 1 })).toBeVisible();
    // Server-rendered and visible before React attaches its click handler.
    await expectHydrated(
      this.page.getByRole("button", { name: /^(DNA|Protein) FASTA$/ }),
      "onClick",
      "the FASTA buttons did not hydrate",
    );
  }

  fastaButton(type: "DNA" | "Protein"): Locator {
    return this.page.getByRole("button", {
      name: `${type} FASTA`,
      exact: true,
    });
  }

  /** The viewer a FASTA button opens, titled "<type> FASTA". */
  fastaViewer(type: "DNA" | "Protein"): FastaViewerDialogPage {
    return new FastaViewerDialogPage(this.page, `${type} FASTA`);
  }
}
