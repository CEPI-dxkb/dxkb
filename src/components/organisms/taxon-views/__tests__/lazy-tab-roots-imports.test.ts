import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const taxonViewsDir = resolve(__dirname, "..");
const viewsDir = resolve(__dirname, "../../../../app/(views)");
const proteinStructureDir = join(viewsDir, "protein-structure");

// Tab client roots that must reach a route only through lazy-tab-roots.
const tabRootModule =
  /^@\/components\/(?:views(?:\/index|\/[a-z-]+-collection)?|interactions\/interactions-subview-shell|phylogeny\/[a-z-]+-phylogeny-panel|taxonomy\/taxonomy-tree-panel)$/;

// The protein-structure page's two client roots, which it reaches through its own lazy module.
const proteinStructureRootModule =
  /^@\/app\/\(views\)\/protein-structure\/protein-structure-(?:collection|member)$/;

/** Module specifiers of the value imports of a tab root in a source in `fromDir`. */
function tabRootValueImports(source: string, fromDir: string): string[] {
  return valueImportsMatching(source, fromDir, tabRootModule);
}

describe("taxon tab factories", () => {
  it("recognizes value imports of a tab root, relative ones included, and lets type imports through", () => {
    const source = [
      'import { GenomeResourceCollection } from "@/components/views";',
      "import {",
      "  FeatureResourceCollection,",
      '} from "@/components/views/feature-resource-collection";',
      'import TreePanel from "@/components/taxonomy/taxonomy-tree-panel";',
      'import "@/components/phylogeny/viral-phylogeny-panel";',
      'import { BacterialPhylogenyPanel } from "@/components/phylogeny/bacterial-phylogeny-panel";',
      'import { InteractionsSubviewShell } from "@/components/interactions/interactions-subview-shell";',
      'import type { ResourceChildCollection } from "@/components/views/resource-child-collection";',
      'import { Tabs } from "@/components/ui/tabs";',
      'import { OverviewCard } from "@/components/views/overview-card";',
      'import { StrainResourceCollection } from "../../views/strain-resource-collection";',
      'import { EpitopeResourceCollection } from "../../views";',
      'import { SerologyResourceCollection } from "@/components/views/index";',
      'import { InteractionsSubviewShell as Shell } from "../../interactions/interactions-subview-shell";',
      'import { LazyGenomeResourceCollection } from "./lazy-tab-roots";',
      'import type { TaxonViewScope } from "./scope";',
    ].join("\n");

    expect(tabRootValueImports(source, taxonViewsDir)).toEqual([
      "@/components/views",
      "@/components/views/feature-resource-collection",
      "@/components/taxonomy/taxonomy-tree-panel",
      "@/components/phylogeny/viral-phylogeny-panel",
      "@/components/phylogeny/bacterial-phylogeny-panel",
      "@/components/interactions/interactions-subview-shell",
      "../../views/strain-resource-collection",
      "../../views",
      "@/components/views/index",
      "../../interactions/interactions-subview-shell",
    ]);
  });

  it("reach their client roots only through lazy-tab-roots", () => {
    // A static import puts the root in every taxon-tab route's chunk group.
    const files = readdirSync(taxonViewsDir).filter(
      (name) => /\.tsx?$/.test(name) && name !== "lazy-tab-roots.tsx",
    );
    expect(files.length).toBeGreaterThan(0);

    const offenders = files.flatMap((name) =>
      tabRootValueImports(
        readFileSync(join(taxonViewsDir, name), "utf8"),
        taxonViewsDir,
      ).map(
        (specifier) => `${name}: ${specifier}`,
      ),
    );

    expect(offenders).toEqual([]);
  });
});

describe("record member pages", () => {
  // `/genome/[genomeId]`, `/feature/[featureId]`, ...: Server Components, so a static import of a
  // table root puts it in the route's first-load chunk group whichever tab is open.
  const memberFiles = readdirSync(viewsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      readdirSync(join(viewsDir, entry.name), { withFileTypes: true })
        .filter((child) => child.isDirectory() && child.name.startsWith("["))
        .flatMap((child) =>
          readdirSync(join(viewsDir, entry.name, child.name))
            .filter((name) => name.endsWith("-member.tsx"))
            .map((name) => join(viewsDir, entry.name, child.name, name)),
        ),
    );

  it("recognizes the protein-structure roots, relative imports included", () => {
    const source = [
      'import { ProteinStructureCollection } from "./protein-structure-collection";',
      'import { ProteinStructureMember } from "@/app/(views)/protein-structure/protein-structure-member";',
      'import type { ProteinStructureMemberProps } from "./protein-structure-member";',
      'import { LazyProteinStructureCollection } from "./lazy-protein-structure-roots";',
    ].join("\n");

    expect(
      valueImportsMatching(source, proteinStructureDir, proteinStructureRootModule),
    ).toEqual([
      "./protein-structure-collection",
      "@/app/(views)/protein-structure/protein-structure-member",
    ]);
  });

  it("finds every record member page", () => {
    expect(
      memberFiles.map((path) => path.slice(viewsDir.length + 1)).sort(),
    ).toEqual(
      expect.arrayContaining([
        "epitope/[epitopeId]/epitope-member.tsx",
        "experiment/[experimentId]/experiment-member.tsx",
        "feature/[featureId]/feature-member.tsx",
        "genome/[genomeId]/genome-member.tsx",
      ]),
    );
  });

  it("reach their table roots only through lazy-tab-roots", () => {
    const offenders = memberFiles.flatMap((path) =>
      tabRootValueImports(readFileSync(path, "utf8"), dirname(path)).map(
        (specifier) => `${path.slice(viewsDir.length + 1)}: ${specifier}`,
      ),
    );

    expect(offenders).toEqual([]);
  });

  it("keep the protein-structure page's collection and member out of its static imports", () => {
    const source = readFileSync(join(proteinStructureDir, "page.tsx"), "utf8");

    expect([
      ...tabRootValueImports(source, proteinStructureDir),
      ...valueImportsMatching(source, proteinStructureDir, proteinStructureRootModule),
    ]).toEqual([]);
  });
});
