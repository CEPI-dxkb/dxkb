import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const helpersPath = resolve(__dirname, "../helpers.ts");

// `helpers.ts` is reached by `/epitope`, `/genome` and `/jobs` only for `formatDate` and
// `namedObjectConfirmation`: the type names (the sort and the chips) belong to the Workspace.
describe("helpers.ts first-load imports", () => {
  it("leaves the type names to the Workspace (its sort and chips)", () => {
    expect(
      valueImportsMatching(
        readFileSync(helpersPath, "utf8"),
        dirname(helpersPath),
        /^@\/lib\/services\/workspace\/type-names$/,
      ),
    ).toEqual([]);
  });
});
