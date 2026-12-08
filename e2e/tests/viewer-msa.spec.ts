import type { Page } from "@playwright/test";

import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  authSessionOverrides,
  workspaceOverrides,
  emptyBackendFallbackOverrides,
  msaMissingTreeError,
  msaMissingTreePath,
  msaUnmatchedNewick,
  msaViewerOverrides,
  msaViewerUrl,
} from "../fixtures/overrides";
import { MsaViewerPage } from "../pages";

async function applyMsaMocks(page: Page, options: { tree?: string } = {}) {
  await applyBackendMocks(page, {
    overrides: [
      // Before workspaceOverrides: first match wins, and its generic preview
      // answer is JSON, which would never parse as an alignment.
      ...msaViewerOverrides(options),
      ...authSessionOverrides,
      ...workspaceOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
}

/** Console errors and uncaught page errors raised after this call. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectViewerChrome(viewer: MsaViewerPage): Promise<void> {
  await expect(viewer.canvas).toHaveAttribute(
    "aria-label",
    /^Alignment\./,
  );
  // At least two canvas tiles (tree and alignment); retried like the rest.
  await expect(viewer.panelHost.locator("canvas").nth(1)).toBeAttached();
  await expect(viewer.heading).toHaveText("test.afa");
  await expect(viewer.summary()).toHaveText(
    "Protein alignment · 6 sequences × 40 columns",
  );
  await expect(viewer.page).toHaveTitle("test.afa | MSA Viewer | DXKB");
}

test.describe("MSA viewer (/viewer/msa)", () => {
  test("renders the alignment with the tree derived beside it", async ({
    page,
  }) => {
    const treeRequest = page.waitForRequest(
      (request) =>
        decodeURIComponent(new URL(request.url()).pathname) ===
        "/api/workspace/preview/e2e-test-user@patricbrc.org/home/test_fasttree.nwk",
    );
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await viewer.goto(msaViewerUrl);

    await treeRequest;
    await expectViewerChrome(viewer);
    // These pass at once, so they only mean something because `goto` waited
    // for the enabled toolbar: `onReady` has run, and the tree reconciliation
    // that would raise a tree notice is set in that same `onReady`.
    await expect(page.getByRole("alert").filter({ hasText: /tree/i })).toHaveCount(0);
    await expect(page.getByText(/^No tree loaded/)).toHaveCount(0);
  });

  test("an explicit tree that cannot be read is a destructive alert over the alignment", async ({
    page,
  }) => {
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await viewer.goto(
      `${msaViewerUrl}?tree=${msaMissingTreePath}`,
    );

    const alert = viewer.alert("Tree could not be loaded");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(msaMissingTreeError);
    await expect(alert.getByRole("button", { name: /^retry/i })).toBeVisible();
    await expect(viewer.canvas).toBeVisible();
    await expect(viewer.summary()).toHaveText(
      "Protein alignment · 6 sequences × 40 columns",
    );
  });

  test("a tree that names no sequence is flagged and can be dropped", async ({
    page,
  }) => {
    await applyMsaMocks(page, { tree: msaUnmatchedNewick });
    const viewer = new MsaViewerPage(page);
    await viewer.goto(msaViewerUrl);

    const alert = viewer.alert("No tree leaf matches a sequence id");
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Show alignment only" }).click();

    await expect(alert).toHaveCount(0);
    await expect(viewer.canvas).toBeVisible();
    await expect(viewer.zoomIn).toBeEnabled();
  });

  test("a legacy /view/MSATree link lands on the viewer", async ({ page }) => {
    await applyMsaMocks(page);
    await page.goto(
      "/view/MSATree/&alignType=protein&path=%2Fe2e-test-user%40patricbrc.org%2Fhome%2Ftest.afa",
    );

    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/viewer/msa/e2e-test-user@patricbrc.org/home/test.afa" &&
        url.search === "",
    );
    const viewer = new MsaViewerPage(page);
    await viewer.waitForViewer();
    await expect(viewer.heading).toHaveText("test.afa");
  });

  test("a path whose encoded slashes hide .. segments is refused before any read", async ({
    page,
  }) => {
    // Unguarded, `..%2F..%2F..%2Fauth%2Fprofile` decodes to `../../../auth/profile`
    // and the preview read resolves to a credentialed GET of /api/auth/profile.
    const reads: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (
        pathname === "/api/auth/profile" ||
        pathname.startsWith("/api/workspace/")
      ) {
        reads.push(request.url());
      }
    });
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await page.goto(
      "/viewer/msa/e2e-test-user%40patricbrc.org/..%2F..%2F..%2Fauth%2Fprofile",
    );

    const alert = viewer.alert("Invalid workspace path");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(
      'The workspace path is not valid: it contains a "." or ".." segment.',
    );
    await expect(viewer.heading).toHaveText("MSA Viewer");
    await expect(viewer.canvas).toHaveCount(0);
    // The page has hydrated and rendered its final state; give a stray read
    // the time to start before checking that none did.
    await page.waitForLoadState("networkidle");
    expect(reads).toEqual([]);
  });

  test("the toolbar drives the viewer without console errors", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await viewer.goto(msaViewerUrl);

    await expect(viewer.zoomIn).toBeEnabled();
    await expect(viewer.zoomOut).toBeEnabled();
    await expect(viewer.fit).toBeEnabled();
    await viewer.zoomIn.click();
    await viewer.zoomOut.click();
    await viewer.fit.click();

    await viewer.colorScheme.click();
    await page.getByRole("option", { name: "Clustal X", exact: true }).click();
    // The trigger's text also holds its chevron glyph.
    await expect(viewer.colorScheme).toHaveText(/^Clustal X(?! by)/);

    const logo = viewer.trackToggle("Sequence logo");
    await expect(logo).toHaveAttribute("aria-pressed", "false");
    await logo.click();
    await expect(logo).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("track_sequence-logo")).toBeVisible();

    await expect(viewer.canvas).toBeVisible();
    expect(
      errors,
      errors.length === 0
        ? undefined
        : `console errors while loading and using the MSA viewer:\n  ${errors.join("\n  ")}`,
    ).toEqual([]);
  });

  test("the toolbar's popups paint over the drawn viewer", async ({ page }) => {
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await viewer.goto(msaViewerUrl);
    // Zoomed in, the alignment overflows and the viewer draws its minimap
    // with the scroll thumb (z-index 100) the bug report showed over the list;
    // the tree's hover canvas (z-index 1000) lies under the list either way.
    await viewer.zoomIn.click();
    await viewer.zoomIn.click();

    await viewer.colorScheme.click();
    const schemes = await viewer.pointsNotOnPopup(viewer.schemeList());
    // Without an overlap the check below would pass whatever the viewer does.
    expect(schemes.overViewer).toBeGreaterThan(0);
    // Soft, so a failure reports both popups.
    expect
      .soft(schemes.covered, "points of the color scheme list painted over")
      .toEqual([]);
    await page.keyboard.press("Escape");
    await expect(viewer.schemeList()).toHaveCount(0);

    await viewer.exportButton.click();
    const exports = await viewer.pointsNotOnPopup(viewer.exportMenu());
    expect(exports.overViewer).toBeGreaterThan(0);
    expect
      .soft(exports.covered, "points of the Export SVG menu painted over")
      .toEqual([]);
  });

  test("Shift + drag opens the selection panel and Clear selection closes it", async ({
    page,
  }) => {
    await applyMsaMocks(page);
    const viewer = new MsaViewerPage(page);
    await viewer.goto(msaViewerUrl);

    // The canvas keeps a height with the panel closed and open: the host's
    // height chain must survive ResourceWorkspace's resizable layout.
    const closed = await viewer.canvasBox();
    expect(closed.width).toBeGreaterThan(0);
    expect(closed.height).toBeGreaterThan(0);
    await expect(viewer.selectionLabel).toHaveCount(0);

    await viewer.shiftDragSelect({ row: 0, col: 2 }, { row: 3, col: 10 });

    await expect(viewer.selectionLabel).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "4 sequences" }),
    ).toBeVisible();
    await expect(viewer.clearSelection).toBeVisible();
    const open = await viewer.canvasBox();
    expect(open.width).toBeGreaterThan(0);
    expect(open.height).toBeGreaterThan(0);

    await viewer.clearSelection.click();
    await expect(viewer.selectionLabel).toHaveCount(0);
    await expect(viewer.clearSelection).toHaveCount(0);
    const cleared = await viewer.canvasBox();
    expect(cleared.height).toBeGreaterThan(0);

    // With nothing selected, the rail's toggle opens the empty-state panel,
    // which says how to select.
    await viewer.panelToggle.click();
    await expect(
      page.getByText("Shift + drag on the alignment to select sequences"),
    ).toBeVisible();
  });
});
