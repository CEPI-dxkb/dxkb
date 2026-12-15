import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const filtersDir = resolve(__dirname, "..");

// The Columns menu's popup (the column list with its search and drag reorder) loads on first open
// through `lazy-columns-menu.tsx`: a value import puts it back in every collection page's first
// load.
const columnsMenuModule =
  /^@\/components\/views\/collection-filters\/columns-menu$/;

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
});
