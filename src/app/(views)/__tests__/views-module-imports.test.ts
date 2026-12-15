import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// `src/components/views/*` are "use client" modules. A Server Component that
// imports one through a barrel puts every module the barrel re-exports into its
// route's client references, so a record page that only needs the shell also
// shipped three collection chunks (about 55 KB gz). Import each module by its
// own path; there is no barrel.
const srcDir = resolve(__dirname, "../../..");
const viewsModule = /^@\/components\/views(?:\/index)?$/;

describe("components/views imports", () => {
  it("recognizes a value import of the barrel and lets module paths and type imports through", () => {
    const source = [
      'import { EntityViewShell } from "@/components/views";',
      'import { OverviewSection } from "@/components/views/index";',
      'import { EntityViewShell as Shell } from "@/components/views/entity-view-shell";',
      'import type { EntityViewTab } from "@/components/views";',
    ].join("\n");

    expect(valueImportsMatching(source, srcDir, viewsModule)).toEqual([
      "@/components/views",
      "@/components/views/index",
    ]);
  });

  it("has no barrel module", () => {
    for (const barrel of ["index.ts", "index.tsx"]) {
      expect(existsSync(join(srcDir, "components/views", barrel))).toBe(false);
    }
  });
});
