import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { maxRqlInValues as limitsMaxRqlInValues } from "@/lib/data-api/limits";
import { maxRqlInValues as rqlMaxRqlInValues } from "@/lib/data-api/rql";
import { valueImportsMatching } from "@/test-helpers/static-imports";

const libDir = resolve(__dirname, "..", "..");

// `data-api/rql` pulls zod and the datafields maps. The href builders reach
// the first load of every page that links to a list view (the workspace
// browser, `/viewer/msa`), so they take `maxRqlInValues` from `data-api/limits`
// instead. `views/rql` (the browser-safe `escapeRqlValue`) is a different
// module and stays allowed.
const dataApiRqlModule = /^@\/lib\/data-api\/rql(?:\.tsx?)?$/;

// `genome-group-href` imports `collection-selection`, so all three must stay
// clear: one that imports `rql` puts it back on the path of the other two.
const clientHelpers = [
  "views/hrefs.ts",
  "genome-view/genome-group-href.ts",
  "views/collection-selection.ts",
];

describe("href builders", () => {
  it("recognizes a value import of data-api/rql and lets limits, views/rql and type imports through", () => {
    const dir = join(libDir, "views");
    const source = [
      'import { maxRqlInValues } from "@/lib/data-api/rql";',
      'import { escapeRqlValue, maxRqlLength } from "../data-api/rql";',
      'export { maxRqlInValues } from "@/lib/data-api/rql";',
      'import type { RqlNode } from "@/lib/data-api/rql";',
      'import { maxRqlInValues as limit } from "@/lib/data-api/limits";',
      'import { escapeRqlValue } from "./rql";',
      'import { maxRqlInValues as other } from "@/lib/data-api/rql-limits";',
    ].join("\n");

    expect(valueImportsMatching(source, dir, dataApiRqlModule)).toEqual([
      "@/lib/data-api/rql",
      "../data-api/rql",
      "@/lib/data-api/rql",
    ]);
  });

  it.each(clientHelpers)("%s has no value import of data-api/rql", (file) => {
    const path = join(libDir, file);

    expect(
      valueImportsMatching(
        readFileSync(path, "utf8"),
        join(path, ".."),
        dataApiRqlModule,
      ),
    ).toEqual([]);
  });

  it("shares one maxRqlInValues between limits and the server rql module", () => {
    expect(limitsMaxRqlInValues).toBe(500);
    expect(rqlMaxRqlInValues).toBe(limitsMaxRqlInValues);
  });
});
