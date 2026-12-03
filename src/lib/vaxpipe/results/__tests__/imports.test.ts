import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const resultsDir = resolve(__dirname, "..");

// `csv-parse/sync` needs a Buffer polyfill, so the results page reads CSV with
// `csv.ts`; `server-only` would make the library unusable in the browser, where
// the dashboard parses the delivered files.
const forbidden = /^csv-parse(?:\/|$)|^server-only$/;

const pureModules = [
  "consensus.ts",
  "csv.ts",
  "format.ts",
  "join.ts",
  "manifest.ts",
  "parse.ts",
  "residues.ts",
  "stats.ts",
  "types.ts",
  "ws-location.ts",
];

describe("results library imports", () => {
  it.each(pureModules)(
    "%s imports neither csv-parse nor server-only",
    (name) => {
      expect(
        valueImportsMatching(
          readFileSync(resolve(resultsDir, name), "utf8"),
          resultsDir,
          forbidden,
        ),
      ).toEqual([]);
    },
  );

  it("would catch a static import of either", () => {
    expect(
      valueImportsMatching(
        'import { parse } from "csv-parse/sync";\nimport "server-only";',
        resultsDir,
        forbidden,
      ),
    ).toEqual(["csv-parse/sync", "server-only"]);
  });
});
