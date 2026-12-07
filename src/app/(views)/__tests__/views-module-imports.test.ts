import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

// `src/components/views/*` are "use client" modules. A Server Component that
// imports one through a barrel puts every module the barrel re-exports into its
// route's client references, so a record page that only needs the shell also
// shipped three collection chunks (about 55 KB gz). Import each module by its
// own path; there is no barrel.
const srcDir = resolve(__dirname, "../../..");
const viewsModule = /^@\/components\/views(?:\/index)?$/;

const recordPageFiles = [
  "app/(views)/serology/[sampleId]/serology-member.tsx",
  "app/(views)/serology/[sampleId]/serology-overview.tsx",
  "app/(views)/strain/[strainId]/strain-member.tsx",
  "app/(views)/strain/[strainId]/strain-overview.tsx",
  "app/(views)/surveillance/[sampleId]/surveillance-member.tsx",
  "app/(views)/surveillance/[sampleId]/surveillance-overview.tsx",
];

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
    expect(existsSync(join(srcDir, "components/views/index.ts"))).toBe(false);
  });

  it("keeps the record pages off the barrel", () => {
    const offenders = recordPageFiles.flatMap((file) =>
      valueImportsMatching(
        readFileSync(join(srcDir, file), "utf8"),
        join(srcDir, file, ".."),
        viewsModule,
      ).map((specifier) => `${file}: ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });
});
