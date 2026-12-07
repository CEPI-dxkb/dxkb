import type { JsonOverride } from "../mocks/backends";
import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  emptyBackendFallbackOverrides,
  genomeScenarioOverrides,
} from "../fixtures/overrides";
import { ResourceCollectionPage } from "../pages";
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

  await header.check();
  await collection.selectAllResults(401);
  await expect(header).toHaveAccessibleName("Deselect all results");
  await expect(header).toBeChecked();
  await expect(collection.allResultsSelectedCount(401)).toBeVisible();

  await header.uncheck();
  await expect(header).toHaveAccessibleName("Select all rows on this page");
  await expect(collection.allResultsSelectedNotice(401)).toHaveCount(0);
  await expect(collection.rowCheckbox(firstRow.genome_id)).not.toBeChecked();
  await expect(collection.rowCheckbox(secondRow.genome_id)).not.toBeChecked();
});

const thirdRow = { genome_id: "1282460.2051", genome_name: "Third genome" };
const threeRows = [firstRow, secondRow, thirdRow];

/** The ids an `in(genome_id,(...))` clause names, as the GENOMES link writes it. */
function listedGenomeIds(rql: string | null) {
  return rql?.match(/in\(genome_id,\(([^)]*)\)\)/)?.[1].split(",");
}

/**
 * A three-genome backend: the row read a list link makes answers with the
 * genomes its `in(genome_id,...)` clause names, and the `selected` read behind
 * GENOMES with the rows asked for. Rows only, so a `facet=` read falls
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

test("GENOMES opens the selected genomes in the same tab from two selected rows", async ({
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
  // The tile's name is its letter, then its label.
  const genomesTile = collection.actionTile("G GENOMES");

  await collection.goto("influenza");
  await collection.rowCheckbox(firstRow.genome_id).check();
  // One row: the rail's Download tile counts it and COPY is there, but there
  // is no GENOMES.
  await expect(collection.downloadTile()).toHaveAccessibleName("DOWNLOAD 1");
  await expect(collection.actionTile("COPY")).toBeVisible();
  await expect(genomesTile).toHaveCount(0);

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
    { tile: "GROUP", dialog: "Add Genomes to Group" },
    { tile: "SERVICES", dialog: "Use selected Genomes in a service" },
    { tile: "COPY", dialog: "Copy selected Genomes (1)" },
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
