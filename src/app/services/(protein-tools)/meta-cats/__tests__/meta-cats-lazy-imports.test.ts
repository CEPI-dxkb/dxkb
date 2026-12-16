import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const metaCatsDir = resolve(__dirname, "..");

// The groups grid brings in DataTable (TanStack Table and Virtual, the column
// controls and the export code); a value import from the page puts it back in
// the route's first load. The page reaches it through `LazyMetaCatsGroupsGrid`,
// which mounts it only once the form holds rows.
const gridModule =
  /^@\/app\/services\/\(protein-tools\)\/meta-cats\/meta-cats-groups-grid$/;
const dataTableModule = /^@\/components\/shared\/data-table(?:-[a-z]+)?$/;

function importsOf(file: string, target: RegExp): string[] {
  return valueImportsMatching(
    readFileSync(resolve(metaCatsDir, file), "utf8"),
    metaCatsDir,
    target,
  );
}

describe("META-Cats page", () => {
  it("recognizes a value import of the grid, relative or aliased, and lets a type import through", () => {
    const source = [
      'import { MetaCatsGroupsGrid } from "./meta-cats-groups-grid";',
      'import { MetaCatsGroupsGrid as Aliased } from "@/app/services/(protein-tools)/meta-cats/meta-cats-groups-grid";',
      'import type { MetaCatsGroupsGrid as Typed } from "./meta-cats-groups-grid";',
      'import { LazyMetaCatsGroupsGrid } from "./lazy-meta-cats-groups-grid";',
    ].join("\n");

    expect(valueImportsMatching(source, metaCatsDir, gridModule)).toEqual([
      "./meta-cats-groups-grid",
      "@/app/services/(protein-tools)/meta-cats/meta-cats-groups-grid",
    ]);
  });

  it("does not import the groups grid statically", () => {
    expect(importsOf("page.tsx", gridModule)).toEqual([]);
  });

  it("does not import DataTable statically", () => {
    expect(importsOf("page.tsx", dataTableModule)).toEqual([]);
  });

  it("loads the grid through a next/dynamic wrapper", () => {
    const wrapper = readFileSync(
      resolve(metaCatsDir, "lazy-meta-cats-groups-grid.tsx"),
      "utf8",
    );

    expect(importsOf("lazy-meta-cats-groups-grid.tsx", gridModule)).toEqual([]);
    expect(wrapper).toMatch(/import\(\s*"\.\/meta-cats-groups-grid"\s*\)/);
  });
});
