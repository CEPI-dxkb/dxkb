import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeScenarioOverrides,
  taxonomyScenarioOverrides,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { OrganismLandingPage, TaxonPage } from "../../pages";
import { failOnRuntimeErrors } from "../../support/runtime-errors";
import { trackRscRequests } from "../../support/rsc-requests";

test.describe("view rail remembers it was collapsed (public)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...workspaceOverrides,
        ...genomeScenarioOverrides,
        ...taxonomyScenarioOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  test("stays collapsed on another route's server render and after a refresh", async ({
    page,
  }) => {
    const assertNoRuntimeErrors = failOnRuntimeErrors(page);
    const { awaitPrefetchesSettled } = trackRscRequests(page);
    const landing = new OrganismLandingPage(page);
    const taxon = new TaxonPage(page);
    await landing.goto("bacteria");
    await landing.viewNav.collapse();
    await awaitPrefetchesSettled(landing.taxonomyLinks);

    await taxon.goto("11520");
    await expect(taxon.viewNav.expandButton).toBeVisible();
    await awaitPrefetchesSettled(taxon.taxonomyLinks);

    await page.reload();
    await expect(taxon.viewNav.expandButton).toBeVisible();
    assertNoRuntimeErrors();
  });
});
