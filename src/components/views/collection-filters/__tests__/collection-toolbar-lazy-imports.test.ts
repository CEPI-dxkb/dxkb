import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const filtersDir = resolve(__dirname, "..");

// The Columns menu's popup (the column list with its search and drag reorder) loads on first open
// through `lazy-columns-menu.tsx`: a value import puts it back in every collection page's first
// load.
const columnsMenuModule =
  /^@\/components\/views\/collection-filters\/columns-menu$/;

// Every module the toolbar menus load on first use.
const lazyMenuModule =
  /^@\/components\/views\/collection-filters\/(?:columns-menu|filters-menu|active-filter-pill|facet-value-list|facet-values)$/;

function valueImportsIn(file: string, target: RegExp): string[] {
  const path = join(filtersDir, file);
  return valueImportsMatching(
    readFileSync(path, "utf8"),
    join(path, ".."),
    target,
  );
}

describe("collection toolbar first-load imports", () => {
  it("collection-toolbar.tsx loads the Columns menu's popup lazily", () => {
    expect(
      valueImportsIn("collection-toolbar.tsx", columnsMenuModule),
    ).toEqual([]);
  });

  // The loaders themselves, and the popup they share for a failed load, reach the menus' code
  // only through `import()`; a value import would put it back in every first load they are in.
  it.each([
    "lazy-columns-menu.tsx",
    "lazy-filters-menu.tsx",
    "lazy-active-filter-pill.tsx",
    "lazy-filters-popover.tsx",
    "menu-load-error.tsx",
  ])("%s reaches no menu's code statically", (file) => {
    expect(valueImportsIn(file, lazyMenuModule)).toEqual([]);
  });
});
