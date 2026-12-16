import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const finderDir = resolve(__dirname, "..");

// DataTable (TanStack Table and Virtual, the column controls, the export code)
// stays out of the route's first load: the page and results card reach it only
// through `LazyResultsTable`, which mounts it once a search has started.
const resultsTableModule =
  /^@\/app\/services\/\(genomics\)\/similar-genome-finder\/results-table$/;
const dataTableModule = /^@\/components\/shared\/data-table(?:-[a-z]+)?$/;

function importsOf(file: string, target: RegExp): string[] {
  return valueImportsMatching(
    readFileSync(resolve(finderDir, file), "utf8"),
    finderDir,
    target,
  );
}

describe("Similar Genome Finder page", () => {
  it("recognizes a value import of the results table, relative or aliased, and lets a type import through", () => {
    const source = [
      'import { ResultsTable } from "./results-table";',
      'import { ResultsTable as Aliased } from "@/app/services/(genomics)/similar-genome-finder/results-table";',
      'import type { ResultsTable as Typed } from "./results-table";',
      'import { LazyResultsTable } from "./lazy-results-table";',
    ].join("\n");

    expect(valueImportsMatching(source, finderDir, resultsTableModule)).toEqual(
      [
        "./results-table",
        "@/app/services/(genomics)/similar-genome-finder/results-table",
      ],
    );
  });

  it.each(["page.tsx", "results-section.tsx"])(
    "%s does not import the results table statically",
    (file) => {
      expect(importsOf(file, resultsTableModule)).toEqual([]);
    },
  );

  it.each(["page.tsx", "results-section.tsx"])(
    "%s does not import DataTable statically",
    (file) => {
      expect(importsOf(file, dataTableModule)).toEqual([]);
    },
  );

  it("loads the results table through a next/dynamic wrapper", () => {
    const wrapper = readFileSync(
      resolve(finderDir, "lazy-results-table.tsx"),
      "utf8",
    );

    expect(importsOf("lazy-results-table.tsx", resultsTableModule)).toEqual([]);
    expect(wrapper).toMatch(/import\(\s*"\.\/results-table"\s*\)/);
  });
});
