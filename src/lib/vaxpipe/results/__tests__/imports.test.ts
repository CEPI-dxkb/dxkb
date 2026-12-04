import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const resultsDir = resolve(__dirname, "..");

// `csv-parse/sync` needs a Buffer polyfill, so the results page reads CSV with
// `csv.ts`; `server-only` would make the library unusable in the browser, where
// the dashboard parses the delivered files.
const forbidden = /^csv-parse(?:\/|$)|^server-only$/;

// Every module in the folder, so one added later is checked without being
// listed here.
const pureModules = readdirSync(resultsDir).filter((name) =>
  name.endsWith(".ts"),
);

describe("results library imports", () => {
  it("checks every module, the ones a hand list once left out included", () => {
    expect(pureModules).toEqual(
      expect.arrayContaining(["branch.ts", "box-plot.ts", "csv.ts"]),
    );
  });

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
