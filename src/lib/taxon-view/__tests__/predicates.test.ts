import type { PhyloManifest, TabContext } from "../tab-context";
import {
  hasSfvt,
  hasStrains,
  hasViralTree,
} from "../predicates";
import { getCuratedLists } from "../curated-lists";

function ctx(
  partial: {
    taxonId?: number;
    lineageNames?: string[];
    lineageIds?: number[];
    manifest?: PhyloManifest | null;
  } = {},
): TabContext {
  return {
    taxonomy: {
      taxonId: partial.taxonId ?? 1,
      lineageNames: partial.lineageNames ?? [],
      lineageIds: partial.lineageIds ?? [],
      scopeRootIds: [],
      scopeLineageNames: partial.lineageNames ?? [],
      scopeLineageIds: partial.lineageIds ?? [],
    },
    phyloManifest: partial.manifest ?? null,
    curatedLists: getCuratedLists(),
  };
}

describe("hasStrains (segmented viruses) — the Lassa vs RVFV canary (doc §5)", () => {
  it("RVFV (class Bunyaviricetes) → true", () => {
    // Rift Valley fever: lineage runs through the CLASS Bunyaviricetes.
    expect(
      hasStrains(
        ctx({
          taxonId: 11588,
          lineageNames: ["Viruses", "Bunyaviricetes", "Hareavirales", "Phenuiviridae"],
        }),
      ),
    ).toBe(true);
  });

  it("Lassa (order Bunyavirales, class Ellioviricetes) → false", () => {
    // Lassa sits under the ORDER Bunyavirales, NOT the class Bunyaviricetes.
    expect(
      hasStrains(
        ctx({
          taxonId: 11620,
          lineageNames: ["Viruses", "Ellioviricetes", "Bunyavirales", "Arenaviridae"],
        }),
      ),
    ).toBe(false);
  });
});

describe("hasSfvt (curated, by lineage id, inherits)", () => {
  it("inherits to a descendant whose ancestor id is listed", () => {
    expect(hasSfvt(ctx({ taxonId: 99999, lineageIds: [10239, 12637, 99999] }))).toBe(true);
  });
});

describe("hasViralTree (data availability, exact id, NO inheritance)", () => {
  it("does NOT inherit — a species does not get its family's tree", () => {
    const manifest: PhyloManifest = { trees: { "11308": {} } };
    expect(hasViralTree(ctx({ taxonId: 2955291, manifest }))).toBe(false);
  });
});
