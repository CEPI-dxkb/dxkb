import type { PhyloManifest, TabContext } from "../tab-context";
import {
  hasSerology,
  hasSfvt,
  hasStrains,
  hasSurveillance,
  hasViralTree,
} from "../predicates";
import type { CuratedLists } from "../curated-lists";

// Fixed lists, so a TAXON_VIEW_POLICY_JSON inherited from the shell cannot
// change what these tests see. Reading the variable is tested in
// curated-lists-env.test.ts.
const curatedLists: CuratedLists = {
  sfvtTaxonIds: new Set([12637]),
  surveillanceLineageNames: new Set(["Alphainfluenzavirus influenzae"]),
  serologyLineageNames: new Set(["Alphainfluenzavirus influenzae"]),
};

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
    curatedLists,
  };
}

describe("hasStrains (segmented viruses) — the Lassa vs RVFV canary (doc §5)", () => {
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

describe("Viruses-root scope shortcut (scopeRootIds contains 10239)", () => {
  // A landing page whose scope is the Viruses root has no single lineage that
  // matches a curated list, so the root itself enables the viral tabs.
  function scoped(
    scopeRootIds: number[],
    lists: CuratedLists = curatedLists,
  ): TabContext {
    const base = ctx({ taxonId: 1 });
    return {
      ...base,
      curatedLists: lists,
      taxonomy: { ...base.taxonomy, scopeRootIds },
    };
  }

  it.each([
    ["Strains", hasStrains],
    ["SFVT", hasSfvt],
    ["Surveillance", hasSurveillance],
    ["Serology", hasSerology],
  ])("enables %s for the Viruses root", (_name, predicate) => {
    expect(predicate(scoped([10239]))).toBe(true);
  });

  it("enables the tabs when Viruses is one of several scope roots", () => {
    const context = scoped([2, 10239]);
    expect(hasStrains(context)).toBe(true);
    expect(hasSfvt(context)).toBe(true);
    expect(hasSurveillance(context)).toBe(true);
    expect(hasSerology(context)).toBe(true);
  });

  it.each([
    ["Strains", hasStrains],
    ["SFVT", hasSfvt],
    ["Surveillance", hasSurveillance],
    ["Serology", hasSerology],
  ])("leaves %s off for scope roots without Viruses", (_name, predicate) => {
    expect(predicate(scoped([2, 2157]))).toBe(false);
  });

  // An empty curated list means no taxon has the data, so the root does not
  // switch the tab on either. Each case empties only the predicate's own list.
  it.each([
    ["SFVT", hasSfvt, { ...curatedLists, sfvtTaxonIds: new Set<number>() }],
    [
      "Surveillance",
      hasSurveillance,
      { ...curatedLists, surveillanceLineageNames: new Set<string>() },
    ],
    [
      "Serology",
      hasSerology,
      { ...curatedLists, serologyLineageNames: new Set<string>() },
    ],
  ])(
    "leaves %s off for the Viruses root when its curated list is empty",
    (_name, predicate, lists) => {
      expect(predicate(scoped([10239], lists))).toBe(false);
    },
  );
});
