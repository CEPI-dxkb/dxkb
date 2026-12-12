import { applyBackendMocks, expect, test } from "../mocks/backends";
import {
  buildEpitopePageOverrides,
  emptyBackendFallbackOverrides,
  epitopePageRows,
  epitopeScenarioOverrides,
} from "../fixtures/overrides";
import { ResourceCollectionPage } from "../pages";

test.use({ storageState: { cookies: [], origins: [] } });

/**
 * The row density lives in the toolbar's "Columns and density" popover. It is
 * a server-rendered preference (a cookie), so a reload draws the chosen
 * height on its first paint. jsdom has no layout, hence a browser.
 */
test("Comfortable rows are taller than Compact ones, and the choice holds over a reload", async ({
  page,
}) => {
  await applyBackendMocks(page, {
    overrides: [
      ...buildEpitopePageOverrides(),
      ...epitopeScenarioOverrides,
      ...emptyBackendFallbackOverrides,
    ],
  });
  const [first] = epitopePageRows;
  const collection = new ResourceCollectionPage(
    page,
    "epitope",
    "epitope",
    first.epitope_id,
    first.epitope_sequence,
  );
  const row = collection.row(first.epitope_id);
  const rowHeight = async () => (await row.boundingBox())?.height;

  await collection.goto("influenza");
  await collection.toolbar.openColumns();
  await expect(collection.toolbar.columnsPanel()).toHaveAccessibleName(
    "Columns and density",
  );
  await expect(collection.toolbar.densityButton("Compact")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await rowHeight()).toBe(26);

  await collection.toolbar.setDensity("Comfortable");
  await expect(collection.toolbar.densityButton("Compact")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect.poll(rowHeight).toBe(32);

  await page.reload();
  await expect(collection.rowCheckbox(first.epitope_id)).toBeVisible();
  expect(await rowHeight()).toBe(32);
  await collection.toolbar.openColumns();
  await expect(
    collection.toolbar.densityButton("Comfortable"),
  ).toHaveAttribute("aria-pressed", "true");
});
