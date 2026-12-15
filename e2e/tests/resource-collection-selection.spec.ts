import type { JsonOverride } from "../mocks/backends";
import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  biosetScenarioOverrides,
  emptyBackendFallbackOverrides,
  epitopeScenarioOverrides,
  experimentScenarioOverrides,
  genomeScenarioOverrides,
  proteinStructureScenarioOverrides,
  surveillanceScenarioOverrides,
} from "../fixtures/overrides";
import { ActionRail, ResourceCollectionPage } from "../pages";
import { e2eSignedInStatePath } from "../auth/storage-state";

test.use({ storageState: { cookies: [], origins: [] } });

/**
 * The selection column's header checkbox in the production build: the React Compiler
 * once froze it unchecked, which only a compiled build shows.
 */

const firstRow = { genome_id: "1282460.2049", genome_name: "Selected genome" };
const secondRow = { genome_id: "1282460.2050", genome_name: "Next genome" };

const pageOneOverride: JsonOverride = {
  url: /\/api\/data\/genome(?=[^#]*[?&]operation=collection(?:&|$))(?=[^#]*[?&]page=1(?:&|$))/,
  method: "GET",
  body: {
    rows: [firstRow, secondRow],
    total: 401,
    facets: {},
    page: 1,
    pageSize: 200,
  },
};

test("the header checkbox follows the page selection and the all-results selection", async ({
  page,
}) => {
  await applyBackendMocks(page, {
    overrides: [
      pageOneOverride,
      ...genomeScenarioOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
  const collection = new ResourceCollectionPage(
    page,
    "genome",
    "genome",
    firstRow.genome_id,
    firstRow.genome_name,
  );
  const header = collection.headerCheckbox();

  await collection.goto("influenza");
  await expect(header).toHaveAccessibleName("Select all rows on this page");
  await expect(header).not.toBeChecked();

  await collection.rowCheckbox(firstRow.genome_id).check();
  await expect(header).toBeChecked({ indeterminate: true });

  await header.check();
  await expect(header).toHaveAccessibleName("Deselect all rows on this page");
  await expect(collection.rowCheckbox(secondRow.genome_id)).toBeChecked();

  await header.uncheck();
  await expect(header).toHaveAccessibleName("Select all rows on this page");
  await expect(collection.rowCheckbox(firstRow.genome_id)).not.toBeChecked();
  await expect(collection.rowCheckbox(secondRow.genome_id)).not.toBeChecked();

  // The whole page selected, the footer offers every result.
  await header.check();
  await collection.selectAllResults(401);
  await expect(header).toHaveAccessibleName("Deselect all results");
  await expect(header).toBeChecked();
  await expect(collection.selectAllResultsButton(401)).toHaveCount(0);

  await header.uncheck();
  await expect(header).toHaveAccessibleName("Select all rows on this page");
  await expect(collection.allResultsSelectedCount(401)).toHaveCount(0);
  await expect(collection.rowCheckbox(firstRow.genome_id)).not.toBeChecked();
  await expect(collection.rowCheckbox(secondRow.genome_id)).not.toBeChecked();
});

const thirdRow = { genome_id: "1282460.2051", genome_name: "Third genome" };
const threeRows = [firstRow, secondRow, thirdRow];

/** The ids an `in(genome_id,(...))` clause names, as the Genomes link writes it. */
function listedGenomeIds(rql: string | null) {
  return rql?.match(/in\(genome_id,\(([^)]*)\)\)/)?.[1].split(",");
}

/**
 * A three-genome backend: the row read a list link makes answers with the
 * genomes its `in(genome_id,...)` clause names, and the `selected` read behind
 * Genomes with the rows asked for. Rows only, so a `facet=` read falls
 * through to `genomeScenarioOverrides`.
 */
const threeGenomesOverrides: JsonOverride[] = [
  {
    url: /\/api\/data\/genome(?:\?|$)/,
    method: "POST",
    matchBody: (body) =>
      (body as { operation?: string } | null)?.operation === "selected",
    body: ({ parsedBody }) => {
      const { ids } = parsedBody as { ids: string[] };
      return { rows: threeRows.filter((row) => ids.includes(row.genome_id)) };
    },
  },
  {
    url: /\/api\/data\/genome(?=[^#]*[?&]operation=collection(?:&|$))(?![^#]*[?&]facet=)/,
    method: "GET",
    body: ({ requestUrl }) => {
      const ids = listedGenomeIds(new URL(requestUrl).searchParams.get("rql"));
      const rows = ids
        ? threeRows.filter((row) => ids.includes(row.genome_id))
        : threeRows;
      return { rows, total: rows.length, facets: {}, page: 1, pageSize: 200 };
    },
  },
];

test("Genomes opens the selected genomes in the same tab from two selected rows", async ({
  page,
}) => {
  await applyBackendMocks(page, {
    overrides: [
      ...threeGenomesOverrides,
      ...genomeScenarioOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
  const collection = new ResourceCollectionPage(
    page,
    "genome",
    "genome",
    firstRow.genome_id,
    firstRow.genome_name,
  );
  // The tile's name is its label; the "G" letter is hidden from it.
  const genomesTile = collection.rail.tile("Genomes");

  await collection.goto("influenza");
  await collection.rowCheckbox(firstRow.genome_id).check();
  // One row: the rail's Download tile counts it and Copy runs, but Genomes,
  // listed in place, is blocked and says why.
  await expect(collection.rail.downloadTile()).toHaveAccessibleName(
    "Download (1 selected)",
  );
  await expect(collection.rail.tile("Copy")).toBeEnabled();
  await expect(genomesTile).toBeDisabled();
  await expect(genomesTile).toHaveAccessibleDescription(
    "Select at least 2 rows",
  );

  await collection.rowCheckbox(thirdRow.genome_id).check();
  await expect(genomesTile).toBeEnabled();
  await genomesTile.click();

  await expect(page).toHaveURL(/\/genome\?rql=/);
  expect(new URL(page.url()).searchParams.get("rql")).toBe(
    `in(genome_id,(${firstRow.genome_id},${thirdRow.genome_id}))`,
  );
  await expect(collection.rowCheckbox(firstRow.genome_id)).toBeVisible();
  await expect(collection.rowCheckbox(thirdRow.genome_id)).toBeVisible();
  await expect(collection.rowCheckbox(secondRow.genome_id)).toHaveCount(0);
});

test.describe("signed in", () => {
  test.use({ storageState: e2eSignedInStatePath });

  // Closing an action dialog hands focus back to the tile that opened it, not
  // the body (see expectEscapeReturnsFocusToTile).
  for (const { tile, dialog } of [
    { tile: "Group", dialog: "Add Genomes to Group" },
    { tile: "Services", dialog: "Use selected Genomes in a service" },
    { tile: "Copy", dialog: "Copy selected Genomes (1)" },
  ]) {
    test(`Escape on the ${tile} dialog returns focus to ${tile}`, async ({
      page,
    }) => {
      await applyBackendMocks(page, {
        overrides: [
          pageOneOverride,
          ...genomeScenarioOverrides,
          ...emptyBackendFallbackOverrides,
        ],
      });
      const collection = new ResourceCollectionPage(
        page,
        "genome",
        "genome",
        firstRow.genome_id,
        firstRow.genome_name,
      );
      await collection.goto("influenza");
      await collection.rowCheckbox(firstRow.genome_id).check();

      await collection.expectEscapeReturnsFocusToTile(tile, dialog);
    });
  }
});

const firstEpitope = { epitope_id: "15780", epitope_type: "Discontinuous peptide" };
const secondEpitope = { epitope_id: "15781", epitope_type: "Linear peptide" };

/** Two epitope rows, so the second body row is an odd (striped) one. */
const twoEpitopesOverride: JsonOverride = {
  url: /\/api\/data\/epitope(?=\?)(?=[^#]*[?&]operation=collection(?:&|$))(?![^#]*[?&]facet=)/,
  method: "GET",
  body: {
    rows: [firstEpitope, secondEpitope],
    total: 2,
    facets: {},
    page: 1,
    pageSize: 200,
  },
};

/**
 * The cascade of §6.2: a plain `hover:` fill compiles before the stripe at the
 * same specificity, so only the `data-[parity=odd]:hover:` compound lets an
 * odd row change on hover. jsdom applies no cascade, so this is pinned here.
 */
test("an odd row and its select cell take the hover fill", async ({ page }) => {
  await applyBackendMocks(page, {
    overrides: [
      twoEpitopesOverride,
      ...epitopeScenarioOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
  const collection = new ResourceCollectionPage(
    page,
    "epitope",
    "epitope",
    firstEpitope.epitope_id,
    firstEpitope.epitope_type,
  );
  await collection.goto("Brucella");

  const row = collection
    .tableRegion()
    .getByRole("row")
    .filter({ has: collection.rowCheckbox(secondEpitope.epitope_id) });
  await expect(row).toHaveAttribute("data-parity", "odd");

  /**
   * The row's and its first cell's fills, and a token's value, each painted
   * on a canvas and read back as RGBA bytes, so `oklch()`, `color-mix()` and
   * `rgb()` spellings of one color compare equal. The token is read on the
   * row: `@theme inline` writes `var(--grid-hover)` into the utility, and the
   * `--grid-*` values are what a theme (or a service scope) sets.
   */
  const fills = (token: string) =>
    row.evaluate((element, name) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("No 2D canvas context");
      const paint = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].join(",");
      };
      const cell = element.querySelector("td");
      if (!cell) throw new Error("The row has no cells");
      return {
        row: paint(getComputedStyle(element).backgroundColor),
        cell: paint(getComputedStyle(cell).backgroundColor),
        token: paint(getComputedStyle(element).getPropertyValue(name).trim()),
      };
    }, token);

  const expectFill = async (token: string) => {
    await expect
      .poll(async () => {
        const { row: rowFill, cell, token: tokenFill } = await fills(token);
        return { row: rowFill === tokenFill, cell: cell === tokenFill };
      })
      .toEqual({ row: true, cell: true });
  };

  await row.hover();
  await expectFill("--grid-hover");

  await collection.rowCheckbox(secondEpitope.epitope_id).check();
  await expect(row).toHaveAttribute("data-selected", "true");
  await row.hover();
  await expectFill("--grid-selected-stripe");
});

/**
 * Tile labels are sentence case at 11 px in a 60 px tile. A single word wider
 * than the tile ("Surveillance", "Experiment") breaks at its soft hyphen, and
 * its accessible name stays the plain word. Layout only a browser computes, so
 * it is pinned here; each collection brings the rail's widest labels.
 */
for (const { route, overrides, tile } of [
  {
    route: "/genome?keyword=influenza",
    overrides: genomeScenarioOverrides,
    tile: "Genomes",
  },
  {
    route: "/surveillance?keyword=sentinel",
    overrides: surveillanceScenarioOverrides,
    tile: "Surveillance",
  },
  {
    route: "/experiment?keyword=influenza",
    overrides: [...experimentScenarioOverrides, ...biosetScenarioOverrides],
    tile: "Experiment",
  },
  {
    route: "/protein-structure?keyword=spike",
    overrides: proteinStructureScenarioOverrides,
    tile: "Structure",
  },
]) {
  test(`every rail label fits its tile beside ${tile}`, async ({ page }) => {
    await applyBackendMocks(page, {
      overrides: [...overrides, ...emptyBackendFallbackOverrides],
    });
    const rail = new ActionRail(page);
    await page.goto(route);
    await expect(rail.tile(tile)).toBeVisible();
    await expect(rail.downloadTile()).toBeVisible();

    await expect(rail.tile(tile)).toHaveAccessibleName(tile);
    expect(await rail.overflowingLabels()).toEqual([]);
  });
}

/**
 * The closed rail sits in its card with the same 4 px either side of the tile, and its count
 * bubble (with its ring) fits the card's content box, which is what clips it. Measured against
 * the card, not the rail: the panel's collapsed size is the rail plus the card's chrome, and a
 * size that leaves out the card's borders pushes the tile into the right border. A closed panel
 * keeps its selection badge, so the bubble is on screen.
 */
for (const { layout, viewport } of [
  { layout: "side by side", viewport: { width: 1440, height: 900 } },
  { layout: "stacked", viewport: { width: 600, height: 900 } },
]) {
  test(`the closed rail fits its card, ${layout}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await applyBackendMocks(page, {
      overrides: [
        ...threeGenomesOverrides,
        ...genomeScenarioOverrides,
        ...emptyBackendFallbackOverrides,
      ],
    });
    const collection = new ResourceCollectionPage(
      page,
      "genome",
      "genome",
      firstRow.genome_id,
      firstRow.genome_name,
    );
    await collection.goto("influenza");
    await collection.rowCheckbox(firstRow.genome_id).check();
    await expect(collection.rail.downloadTile()).toHaveAccessibleName(
      "Download (1 selected)",
    );
    await collection.rail.toggle().click();
    await expect(collection.rail.toggle()).toHaveAccessibleName(
      "Show details panel",
    );
    // Wait for the collapse to settle before measuring.
    await expect(collection.rail.body()).toHaveCount(0);

    const { content, tile, toggle, bubbleWithRing } =
      await collection.rail.geometryInCard();
    expect(bubbleWithRing).not.toBeNull();
    const bubble = bubbleWithRing ?? tile;
    if (layout === "side by side") {
      expect(tile.left - content.left).toBeCloseTo(4, 0);
      expect(content.right - tile.right).toBeCloseTo(4, 0);
      expect(
        (toggle.left + toggle.right) / 2 - (content.left + content.right) / 2,
      ).toBeCloseTo(0, 0);
    }
    if (layout === "stacked") {
      expect(tile.top - content.top).toBeCloseTo(content.bottom - tile.bottom, 0);
    }
    expect(bubble.right).toBeLessThanOrEqual(content.right);
    expect(bubble.left).toBeGreaterThanOrEqual(content.left);
    expect(bubble.top).toBeGreaterThanOrEqual(content.top);
    expect(bubble.bottom).toBeLessThanOrEqual(content.bottom);
    expect(tile.bottom).toBeLessThanOrEqual(content.bottom);
  });
}
