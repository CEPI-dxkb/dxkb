import type { Page } from "@playwright/test";
import { test, expect, applyBackendMocks } from "../../mocks/backends";
import {
  authSessionOverrides,
  workspaceOverrides,
  jobsOverrides,
  emptyBackendFallbackOverrides,
} from "../../fixtures/overrides";
import { ServiceFormPage, SignInPage, WorkspacePage } from "../../pages";

/**
 * Named content proves a page rendered; this proves nothing is still filling
 * in: no skeleton is left and every image not loaded lazily has arrived.
 */
async function expectNothingLoading(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.images)
          .filter((image) => image.loading !== "lazy")
          .every((image) => image.complete),
      ),
    )
    .toBe(true);
}

test.describe("visual regression", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...authSessionOverrides,
        ...workspaceOverrides,
        ...jobsOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
  });

  test("home page matches snapshot", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Welcome to the Disease X Knowledge Base",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Quick Access to Viral Data" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Database Statistics" }),
    ).toBeVisible();
    await expectNothingLoading(page);
    await expect(page).toHaveScreenshot("home.png", {
      fullPage: true,
      timeout: 15_000,
    });
  });

  test("sign-in page matches snapshot", async ({ page, context }) => {
    await context.clearCookies();
    const signIn = new SignInPage(page);
    await signIn.goto();
    await signIn.waitUntilInteractive();
    await expectNothingLoading(page);
    await expect(page).toHaveScreenshot("sign-in.png", { fullPage: true });
  });

  test("workspace browser matches snapshot", async ({ page }) => {
    // A fixed clock, so a listing's relative dates ("2 months ago") and the
    // footer's Updated time read the same on every run; the Updated time is
    // masked as well, since it is drawn in the host's time zone.
    await page.clock.setFixedTime(new Date("2026-05-01T12:00:00Z"));
    await page.goto("/workspace");
    await page.waitForURL(/\/workspace\/[^/]+\/home/, { timeout: 10_000 });
    const workspace = new WorkspacePage(page);
    // The header's h1 replaces the loading skeleton; the home root has no
    // ancestor trail to wait for.
    await workspace.waitForBrowser();
    // The listing loads client-side, so it also rules out the pre-hydration
    // state Firefox used to snapshot.
    await expect(page.getByText("This folder is empty")).toBeVisible();
    await expect(workspace.refreshButton).toHaveAccessibleName(
      /^Updated \d/,
    );
    await expectNothingLoading(page);
    await expect(page).toHaveScreenshot("workspace.png", {
      fullPage: true,
      // The footer's Updated button, which the Workspace shares with Jobs (`GridUpdatedButton`).
      mask: [page.getByTestId("jobs-last-updated")],
    });
  });

  test("genome-assembly form matches snapshot", async ({ page }) => {
    const form = new ServiceFormPage(page, "Genome Assembly");
    await form.goto("/services/genome-assembly");
    await form.waitForHydration();
    await expect(form.submitButton("Assemble")).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Assembly strategy" }),
    ).toHaveText("Auto");
    await expectNothingLoading(page);
    await expect(page).toHaveScreenshot("genome-assembly.png", {
      fullPage: true,
    });
  });

  test("jobs page matches snapshot", async ({ page }) => {
    await page.goto("/jobs");
    await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
    await expect(page.getByText("job-001", { exact: true })).toBeVisible();
    await expect(page.getByText("job-002", { exact: true })).toBeVisible();
    await expect(page).toHaveScreenshot("jobs.png", {
      fullPage: true,
      mask: [page.getByTestId("jobs-last-updated")],
    });
  });
});
