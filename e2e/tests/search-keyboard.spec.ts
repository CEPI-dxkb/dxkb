import { test, expect, applyBackendMocks } from "../mocks/backends";
import {
  journeyOverrides,
  workspacePopulatedOverrides,
} from "../fixtures/overrides";
import { CommandPalette, Navbar } from "../pages";

// /api/data/search returns zero hits so /search renders "No results found"; both
// describe blocks navigate there.
const emptyDataApiResponse = Object.fromEntries(
  [
    "taxonomy", "genome", "strain", "genome_feature", "protein_feature",
    "epitope", "protein_structure", "surveillance", "serology", "experiment",
  ].map((type) => [
    type,
    { result: { response: { docs: [], numFound: 0, maxScore: 0, numFoundExact: true } } },
  ]),
);

const dataApiOverride = {
  url: /\/api\/data\/search$/,
  method: "POST",
  body: emptyDataApiResponse,
} as const;

test.describe("global search (keyboard journey)", () => {
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
        dataApiOverride,
      ],
    });
  });

  test("typing in navbar search and pressing Enter routes to /search", async ({ page }) => {
    // Home hides the navbar SearchBar; /jobs is signed in and renders it.
    await page.goto("/jobs");

    const searchInput = new Navbar(page).searchField();
    await expect(searchInput).toBeVisible();

    await searchInput.click();
    await page.keyboard.type("influenza");
    await page.keyboard.press("Enter");

    await page.waitForURL(/\/search\?type=[^&]+&q=influenza$/, {
      timeout: 10_000,
    });
    expect(page.url()).toMatch(/q=influenza/);
    expect(page.url()).toMatch(/type=everything/);

    await expect(
      page.getByRole("heading", { level: 1, name: /results for influenza/i }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("No results found")).toBeVisible();
  });

  test("Tab moves focus from search input without dismissing it", async ({ page }) => {
    await page.goto("/jobs");
    const searchInput = new Navbar(page).searchField();
    await searchInput.click();
    await expect(searchInput).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(searchInput).not.toBeFocused();
    await expect(searchInput).toBeVisible();
  });
});

test.describe("command palette (Cmd+K)", () => {
  // The data_api mock is needed because the Enter test routes to /search, which fires a
  // Solr POST on mount.
  test.beforeEach(async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [
        ...workspacePopulatedOverrides,
        ...journeyOverrides,
        dataApiOverride,
      ],
    });
  });

  test("Esc closes the palette", async ({ page }) => {
    await page.goto("/jobs");
    const dialog = await new CommandPalette(page).openWithShortcut();

    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
  });

  test("ArrowDown then Enter routes to a navigation item", async ({ page }) => {
    await page.goto("/jobs");
    const dialog = await new CommandPalette(page).openWithShortcut();

    // The first ArrowDown gives the list an active option (the input's active
    // descendant); a second one must move it to a different option, and ArrowUp
    // brings it back for Enter.
    const input = dialog.getByRole("combobox");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", /.+/);
    const first = await input.getAttribute("aria-activedescendant");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(input).not.toHaveAttribute(
      "aria-activedescendant",
      first ?? "",
    );
    await page.keyboard.press("ArrowUp");
    await expect(input).toHaveAttribute("aria-activedescendant", first ?? "");
    await page.keyboard.press("Enter");

    await page.waitForURL(/\/workspace\//, { timeout: 10_000 });
    expect(new URL(page.url()).pathname).toMatch(/^\/workspace\//);
  });

  test("typing a query then Enter routes to /search", async ({ page }) => {
    await page.goto("/jobs");
    await new CommandPalette(page).openWithShortcut();

    await page.keyboard.type("influenza");

    await page.keyboard.press("Enter");

    await page.waitForURL(/\/search\?type=[^&]+&q=influenza$/, {
      timeout: 10_000,
    });
    expect(page.url()).toMatch(/q=influenza/);
    expect(page.url()).toMatch(/type=everything/);
  });
});
