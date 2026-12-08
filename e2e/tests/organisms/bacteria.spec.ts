import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeScenarioOverrides,
  taxonGenomeCounts,
  workspaceOverrides,
} from "../../fixtures/overrides";
import { OrganismLandingPage } from "../../pages/organism-landing-page";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("bacteria organism landing page — mobile pill nav", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...workspaceOverrides, ...genomeScenarioOverrides, ...emptyBackendFallbackOverrides],
    });
  });

  test("pill hides on scroll-down and reveals on scroll-up", async ({ page }) => {
    const landing = new OrganismLandingPage(page);
    await landing.goto("bacteria");

    await expect(landing.mobileViewsPill).toBeVisible();

    await landing.scrollTo(300);
    await expect.poll(() => landing.mobileViewsPillOpacity(), { timeout: 2000 }).toBe(0);

    await landing.scrollTo(0);
    await expect.poll(() => landing.mobileViewsPillOpacity(), { timeout: 2000 }).toBe(1);
  });

  test("pill still hides on scroll-down after the view sheet is opened and closed (regression: focus-within override)", async ({ page }) => {
    // Focus restored to the trigger on close must not override the scroll-hide
    // transform via :focus-within.
    const landing = new OrganismLandingPage(page);
    await landing.goto("bacteria");

    const pill = landing.mobileViewsPill;
    await expect(pill).toBeVisible();

    await pill.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    await landing.scrollTo(300);
    await expect.poll(() => landing.mobileViewsPillOpacity(), { timeout: 2000 }).toBe(0);
  });
});

test.describe("bacteria organism landing page", () => {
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
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  test("renders the curated overview and shared taxonomy views", async ({ page }) => {
    const landing = new OrganismLandingPage(page);

    await landing.goto("bacteria");

    await expect(page.getByRole("heading", { level: 1, name: "Bacteria" })).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await expect(landing.getKpi("Genomes")).toContainText(
      taxonGenomeCounts["2"].toLocaleString("en-US"),
    );
    await expect(landing.getGenusCard("Escherichia")).toContainText("128,450 genomes");
    await landing.expectDonut("Genus");
    await landing.expectDonut("Host Name");
    await landing.expectDonut("Isolation Country");

    // Every view is listed; those that do not apply are greyed, not hidden.
    await expect(landing.viewNav.viewButtons).toHaveCount(16);
    await expect(landing.viewNav.disabledViewButtons).toHaveText([
      "Phylogeny",
      "Strains",
      "SFVT",
      "Surveillance",
      "Serology",
    ]);

    await page.getByRole("button", { name: /Genomes/ }).click();
    await expect(page).toHaveURL(/\/organisms\/bacteria\?tab=genomes/);
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByText("Genome table filtering and pagination")).toHaveCount(0);
    await expect(page.getByRole("main")).toHaveCSS("padding-bottom", "0px");
    await expect.poll(async () =>
      landing.shell.evaluate((element) => Math.round(element.getBoundingClientRect().bottom)),
    ).toBe(await page.evaluate(() => window.innerHeight));

    await page.goto("/organisms/bacteria?tab=phylogeny");
    await expect(page).toHaveURL(/\/organisms\/bacteria$/);
  });

  test("matches the visual snapshot", async ({ page }) => {
    const landing = new OrganismLandingPage(page);

    await landing.goto("bacteria");
    await landing.waitForOverview(
      ["Phylogeny", "Strains", "SFVT", "Surveillance", "Serology"],
      ["Genus", "Host Name", "Isolation Country"],
    );
    await expect(page).toHaveScreenshot("bacteria-organism-landing.png", {
      fullPage: true,
      timeout: 15_000,
    });
  });
});
