import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const shellDir = resolve(__dirname, "..");

// The client shell imports no view's collection options: each is built from the
// view's `fields.ts`, which brings the datafields map and zod into every taxon and
// organism page's first load. The Server Component hands the shell its managed params.
const viewModule =
  /^@\/components\/organisms\/landing-shell\/organism-tab-collection-options$|^@\/lib\/[a-z0-9-]+-view(?:\/|$)/;

describe("LandingShellClient", () => {
  it("recognizes a value import of the options barrel or a view module, and lets type imports through", () => {
    const source = [
      'import { organismTabCollectionOptions } from "./organism-tab-collection-options";',
      'import { genomeCollectionOptions } from "@/lib/genome-view";',
      'import { strainMetadata } from "@/lib/strain-view/fields";',
      'import type { CollectionStateOptions } from "@/lib/views/collection-state";',
      'import type { genomeCollectionOptions as options } from "@/lib/genome-view";',
      'import { toQueryString } from "@/lib/url";',
      'import { deleteManagedParams } from "./managed-params";',
    ].join("\n");

    expect(valueImportsMatching(source, shellDir, viewModule)).toEqual([
      "./organism-tab-collection-options",
      "@/lib/genome-view",
      "@/lib/strain-view/fields",
    ]);
  });

  it("imports no view's collection options, only the managed params the server passes", () => {
    expect(
      valueImportsMatching(
        readFileSync(resolve(shellDir, "landing-shell-client.tsx"), "utf8"),
        shellDir,
        viewModule,
      ),
    ).toEqual([]);
  });

  it("keeps the helper that clears the params free of view modules too", () => {
    expect(
      valueImportsMatching(
        readFileSync(resolve(shellDir, "managed-params.ts"), "utf8"),
        shellDir,
        viewModule,
      ),
    ).toEqual([]);
  });
});
