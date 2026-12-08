import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeSequenceScenarioOverrides,
} from "../fixtures/overrides";
import { TaxonPage } from "../pages";

test.use({ storageState: { cookies: [], origins: [] } });

const taxonId = "11974";
const sequenceId = "1282460.2049.con.0001";

test.describe("Taxon Sequences tab", () => {
  test("lists the sequences of the taxon's genomes", async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...genomeSequenceScenarioOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
    const taxon = new TaxonPage(page);
    await taxon.gotoSequences(taxonId);

    await expect(taxon.sequenceRowCheckbox(sequenceId)).toBeVisible();
    await expect(taxon.sequencesLoadError.root).toHaveCount(0);
  });
});
