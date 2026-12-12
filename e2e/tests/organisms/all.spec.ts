import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeScenarioOverrides,
  taxonGenomeCounts,
  taxonomyTreeScenarioOverrides,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { OrganismLandingPage } from "../../pages/organism-landing-page";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("all organisms landing page", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        {
          url: /\/api\/e2e-mock\/data\/genome\/\?.*limit\(1\)$/,
          method: "GET",
          body: [],
          headers: { "Content-Range": "items 0-0/0" },
        },
        ...workspaceOverrides,
        ...genomeScenarioOverrides,
        // The strict guard aborts any unmocked /api/** request, so the Taxa Tree's
        // /api/taxonomy-tree route needs the data-free bundle.
        ...taxonomyTreeScenarioOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  test("renders the curated overview and composite shared views", async ({ page }) => {
    const landing = new OrganismLandingPage(page);

    await landing.goto("all");

    await expect(page.getByRole("heading", { level: 1, name: "All Organisms" })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    // Cellular organisms plus Viruses: the tile sums both roots' live counts.
    await expect(landing.getKpi("Genomes")).toContainText(
      (taxonGenomeCounts["131567"] + taxonGenomeCounts["10239"]).toLocaleString(
        "en-US",
      ),
    );
    await expect(page.getByRole("heading", { name: "Featured Organisms" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Domains and Viruses" })).toBeVisible();
    await expect(page.getByRole("link", { name: "View Viruses overview" })).toHaveAttribute(
      "href",
      "/taxonomy/10239",
    );
    // These only prove the charts render: the e2e mock keys on the first eq(taxon_lineage_ids,...), so only overview.test.tsx guards their two-root scope.
    await landing.expectDonut("Host Group");
    await landing.expectDonut("Isolation Country");

    // Every view is listed; one that does not apply is greyed, not hidden.
    await expect(landing.viewNav.viewButtons).toHaveCount(16);
    await expect(landing.viewNav.disabledViewButtons).toHaveText(["Phylogeny"]);
    await expect(page.getByRole("button", { name: /Interactions/ })).toBeVisible();

    await landing.viewNav.waitForHydration();
    await page.getByRole("button", { name: /Taxa Tree/ }).click();
    await expect(page).toHaveURL(/\/organisms\/all\?tab=taxa-tree/);
    await expect(page.getByRole("table")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "cellular organisms", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Viruses", exact: true })).toBeVisible();

    // In the view rail: the Genomes table's action rail has a "Genomes" tile.
    await landing.viewNav.tab("Genomes").click();
    await expect(page).toHaveURL(/\/organisms\/all\?tab=genomes/);
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByText("This view is coming soon")).toHaveCount(0);

    await page.goto("/organisms/all?tab=phylogeny");
    await expect(page).toHaveURL(/\/organisms\/all$/);

    await page.goto("/organisms/all?tab=unknown");
    await expect(page).toHaveURL(/\/organisms\/all$/);
  });

  test("matches the visual snapshot", async ({ page }) => {
    const landing = new OrganismLandingPage(page);

    await landing.goto("all");
    await landing.waitForOverview(["Phylogeny"], ["Host Group", "Isolation Country"]);
    await expect(page).toHaveScreenshot("all-organism-landing.png", {
      fullPage: true,
      timeout: 15_000,
    });
  });
});
