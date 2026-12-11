import type { Page } from "@playwright/test";
import type { JsonOverride } from "../mocks/backends";
import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  taxonomyOfTwoResultsOverride,
  taxonomyScenarioOverrides,
} from "../fixtures/overrides";
import { TaxonomyCollectionPage } from "../pages";

test.use({ storageState: { cookies: [], origins: [] } });

async function mockTaxonomy(page: Page, first: JsonOverride[] = []) {
  await applyBackendMocks(page, {
    overrides: [
      ...first,
      ...taxonomyScenarioOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
}

test.describe("Taxonomy collection", () => {
  test("searches Taxa canonically and opens the selected Taxon", async ({ page }) => {
    await mockTaxonomy(page);
    const taxonomyPage = new TaxonomyCollectionPage(page);
    await taxonomyPage.searchFromWelcome("influenza");
    await taxonomyPage.expectCollection("influenza");
    await taxonomyPage.expectTaxonVisible("11520");
    await taxonomyPage.selectTaxon("11520", "Influenza A virus");
    await taxonomyPage.openServices();
    await taxonomyPage.expectServiceOptions();
  });

  test("waits for a narrowed query's results before resolving every matching Taxon", async ({
    page,
  }) => {
    // The footer offers every result only while there are more than the page
    // shows.
    await mockTaxonomy(page, [taxonomyOfTwoResultsOverride]);
    // Hold the narrowed query's rows so the previous rows and total are still on
    // screen. Registered after the mocks, so it is matched first.
    let releaseNarrowed!: () => void;
    const narrowedHeld = new Promise<void>((resolve) => {
      releaseNarrowed = resolve;
    });
    let narrowedRequested = false;
    const isNarrowedQuery = (url: URL) =>
      url.pathname === "/api/data/taxonomy" &&
      url.searchParams.get("rql")?.includes("keyword(virus)") === true;
    await page.route(
      isNarrowedQuery,
      async (route) => {
        if (route.request().method() === "GET") {
          narrowedRequested = true;
          await narrowedHeld;
        }
        await route.fallback();
      },
    );
    const taxonomyPage = new TaxonomyCollectionPage(page);
    await taxonomyPage.searchFromWelcome("influenza");
    await taxonomyPage.expectTaxonVisible("11520");

    await taxonomyPage.filterCollection("virus");
    await expect.poll(() => narrowedRequested).toBe(true);
    await taxonomyPage.selectAllResults();
    await taxonomyPage.servicesTile().click();

    await taxonomyPage.expectRefreshing(true);
    await taxonomyPage.expectStaleRows(true);
    await expect(
      page.getByRole("heading", { name: "Use selected Taxa in a service" }),
    ).toHaveCount(0);
    await expect(page.getByText("Could not complete action")).toHaveCount(0);

    // The fixture serves the same row to both queries, so only the refresh status tells
    // them apart.
    const narrowedResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        isNarrowedQuery(new URL(response.url())),
    );
    releaseNarrowed();
    await narrowedResponse;
    await taxonomyPage.expectRefreshing(false);
    await taxonomyPage.expectStaleRows(false);
    await taxonomyPage.expectServiceOptions();
    await expect(page.getByText("Could not complete action")).toHaveCount(0);
    await taxonomyPage.expectEscapeReturnsFocusToServices();
  });
});
