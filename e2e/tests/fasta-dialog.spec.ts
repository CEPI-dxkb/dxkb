import { readFile } from "node:fs/promises";
import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  downloadFeatureCollectionOverride,
  downloadFeatureRows,
  e2eDnaResidues,
  e2eProteinResidues,
  emptyBackendFallbackOverrides,
  fastaGatewayOverrides,
  genomeFeatureScenarioOverrides,
} from "../fixtures/overrides";
import { FeatureMemberPage, ResourceCollectionPage } from "../pages";

/**
 * The FASTA viewer end to end: the Feature page's DNA/Protein FASTA buttons and
 * a Feature table's FASTA tile. The unit tests cannot show the real
 * `/api/data/genome_feature/fasta` round trip through the loopback, a download
 * event, a clipboard write, or focus returning to the control that opened the
 * dialog. Signed out: the loopback is plain HTTP and the repository sends a
 * token over HTTPS only.
 */
test.use({ storageState: { cookies: [], origins: [] } });

const [feature] = downloadFeatureRows;

// The fixture's own record: `na_length` and `aa_length` give it both types.
const dnaFasta = `>${feature.feature_id}\n${e2eDnaResidues}\n`;
const proteinFasta = `>${feature.feature_id}\n${e2eProteinResidues}\n`;

// The Feature page names the file by the feature's `patric_id`, whose `|` is
// not a file-name character.
const featureFileBase = feature.patric_id.replace("|", "_");

const overrides = [
  ...fastaGatewayOverrides,
  downloadFeatureCollectionOverride,
  ...genomeFeatureScenarioOverrides,
  ...emptyBackendFallbackOverrides,
];

test.describe("Feature page", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, { overrides });
  });

  test("Protein FASTA opens the sequence, downloads it and returns focus on Escape", async ({
    page,
  }) => {
    const featurePage = new FeatureMemberPage(page);
    await featurePage.goto(feature.feature_id);
    await expect(featurePage.fastaButton("DNA")).toBeVisible();

    const sent = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/data/genome_feature/fasta",
    );
    await featurePage.fastaButton("Protein").click();

    const viewer = featurePage.fastaViewer("Protein");
    await expect(viewer.dialog).toBeVisible();
    expect((await sent).postDataJSON()).toEqual({
      type: "protein",
      ids: [feature.feature_id],
    });
    const sequence = viewer.sequence("Protein");
    await expect(sequence).toHaveText(proteinFasta);
    await expect(
      viewer.dialog.getByText("1 record · 10 residues"),
    ).toBeVisible();
    // One type, so no switch.
    await expect(viewer.typeTab("DNA")).toHaveCount(0);

    const saved = page.waitForEvent("download");
    await viewer.downloadButton().click();
    const download = await saved;
    expect(download.suggestedFilename()).toBe(
      `${featureFileBase}.protein.fasta`,
    );
    expect(await readFile(await download.path(), "utf8")).toBe(proteinFasta);
    // Saving leaves the dialog open.
    await expect(viewer.dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(viewer.dialog).toBeHidden();
    await expect(featurePage.fastaButton("Protein")).toBeFocused();
  });

  test("DNA FASTA opens the DNA sequence", async ({ page }) => {
    const featurePage = new FeatureMemberPage(page);
    await featurePage.goto(feature.feature_id);

    await featurePage.fastaButton("DNA").click();

    const viewer = featurePage.fastaViewer("DNA");
    await expect(viewer.dialog).toBeVisible();
    await expect(viewer.sequence("DNA")).toHaveText(dnaFasta);

    await page.keyboard.press("Escape");
    await expect(viewer.dialog).toBeHidden();
    await expect(featurePage.fastaButton("DNA")).toBeFocused();
  });

  test("Copy puts the shown sequence on the clipboard", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "Only Chromium accepts Playwright's clipboard-read/clipboard-write permissions; Firefox rejects them as unknown and WebKit's headless clipboard is unreliable",
    );
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const featurePage = new FeatureMemberPage(page);
    await featurePage.goto(feature.feature_id);

    await featurePage.fastaButton("Protein").click();
    const viewer = featurePage.fastaViewer("Protein");
    const sequence = viewer.sequence("Protein");
    await expect(sequence).toHaveText(proteinFasta);

    await viewer.copyButton().click();

    await expect(page.getByText("FASTA copied to clipboard")).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(await sequence.textContent());
    expect(clipboard).toBe(proteinFasta);
  });
});

test.describe("Feature table", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, { overrides });
  });

  test("the FASTA tile opens the selection, switches type and returns focus on Escape", async ({
    page,
  }) => {
    const collection = new ResourceCollectionPage(
      page,
      "feature",
      "genome_feature",
      feature.feature_id,
      feature.product,
    );
    await collection.goto("replicase");
    // With nothing selected FASTA is listed but blocked, and says why.
    await expect(collection.fastaTile()).toBeDisabled();
    await expect(collection.fastaTile()).toHaveAccessibleDescription(
      "Select rows first",
    );

    await collection.selectRow();
    await expect(collection.fastaTile()).toBeEnabled();

    await collection.fastaTile().click();

    const viewer = collection.fastaViewer("FASTA of 1 selected");
    await expect(viewer.dialog).toBeVisible();
    // DNA first, and both types on offer for a CDS with both lengths.
    await expect(viewer.typeTab("DNA")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(viewer.sequence("DNA")).toHaveText(dnaFasta);

    await viewer.typeTab("Protein").click();
    await expect(viewer.typeTab("Protein")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(viewer.sequence("Protein")).toHaveText(proteinFasta);

    // The switch changes the file: Download follows the type on show.
    const saved = page.waitForEvent("download");
    await viewer.downloadButton().click();
    const download = await saved;
    expect(download.suggestedFilename()).toBe(
      "features-selected.protein.fasta",
    );
    expect(await readFile(await download.path(), "utf8")).toBe(proteinFasta);

    await page.keyboard.press("Escape");
    await expect(viewer.dialog).toBeHidden();
    await expect(collection.fastaTile()).toBeFocused();
  });
});
