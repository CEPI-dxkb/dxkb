import type { ComponentType } from "react";

import { buildTabContext } from "../tab-context";
import type { PhyloManifest } from "../tab-context";
import { getCuratedLists } from "../curated-lists";
import { applyTabAvailability, resolveTabs } from "../tab-policy";
import { guideUrls } from "@/lib/guides/guide-urls";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";
import type {
  OrganismLandingView,
  OrganismViewKey,
} from "@/components/organisms/types";

function tax(over: Partial<OrganismTaxonomy>): OrganismTaxonomy {
  return {
    taxonId: 1,
    taxonName: "x",
    taxonRank: "species",
    lineageNames: [],
    lineageIds: [],
    genomes: 0,
    ...over,
  };
}

function enabledKeys(
  taxon: OrganismTaxonomy,
  manifest: PhyloManifest | null = null,
): Set<OrganismViewKey> {
  const ctx = buildTabContext(taxon, manifest, getCuratedLists());
  const tabs = resolveTabs(ctx);
  return new Set(tabs.filter((t) => t.enabled !== false).map((t) => t.key));
}

const baseline: OrganismViewKey[] = [
  "overview", "taxa-tree", "genomes", "sequences", "features",
  "protein-structures", "domains-and-motifs", "epitopes", "experiments",
];

describe("resolveTabs — structure", () => {
  it("always returns all 16 tabs in fixed order", () => {
    const tabs = resolveTabs(buildTabContext(null, null, getCuratedLists()));
    expect(tabs).toHaveLength(16);
    expect(tabs.map((t) => t.key)).toEqual([
      "overview", "phylogeny", "taxa-tree", "strains", "genomes",
      "amr-phenotypes", "sequences", "features", "protein-structures",
      "domains-and-motifs", "sfvt", "epitopes", "experiments",
      "surveillance", "serology", "interactions",
    ]);
  });

  it("baseline tabs are always enabled regardless of taxon content", () => {
    const keys = enabledKeys(tax({}));
    for (const k of baseline) expect(keys.has(k)).toBe(true);
  });

  it("disabled tabs carry a disabledReason", () => {
    const ctx = buildTabContext(tax({ lineageNames: ["Viruses"] }), null, getCuratedLists());
    const interactions = resolveTabs(ctx).find((t) => t.key === "interactions");
    expect(interactions?.enabled).toBe(false);
    expect(interactions?.disabledReason).toMatch(/bacterial/i);
  });

  it("applies a Component override (overview)", () => {
    function CustomOverview() { return null; }
    const ctx = buildTabContext(tax({}), null, getCuratedLists());
    const tabs = resolveTabs(ctx, { overview: { Component: CustomOverview as ComponentType } });
    expect(tabs.find((t) => t.key === "overview")?.Component).toBe(CustomOverview);
  });
});

describe("resolveTabs — doc §5 truth table (conditional tabs only)", () => {
  const cond: OrganismViewKey[] = [
    "phylogeny", "amr-phenotypes", "strains", "surveillance", "serology", "sfvt",
    "interactions",
  ];
  function condEnabled(taxon: OrganismTaxonomy, manifest?: PhyloManifest | null) {
    const keys = enabledKeys(taxon, manifest ?? null);
    return cond.filter((k) => keys.has(k));
  }

  it("Hepatitis E virus (291484) — zero conditional", () => {
    expect(condEnabled(tax({ taxonId: 291484, lineageNames: ["Viruses", "Hepeviridae"], lineageIds: [10239, 291484] }))).toEqual([]);
  });

  it("SARS-CoV-2 (2697049) — zero conditional", () => {
    expect(condEnabled(tax({ taxonId: 2697049, lineageNames: ["Viruses", "Coronaviridae"], lineageIds: [10239, 2697049] }))).toEqual([]);
  });

  it("Dengue (12637) — SFVT only", () => {
    expect(condEnabled(tax({ taxonId: 12637, lineageNames: ["Viruses", "Flaviviridae"], lineageIds: [10239, 12637] }))).toEqual(["sfvt"]);
  });

  it("Monkeypox (10244) — SFVT only", () => {
    expect(condEnabled(tax({ taxonId: 10244, lineageNames: ["Viruses", "Poxviridae"], lineageIds: [10239, 10244] }))).toEqual(["sfvt"]);
  });

  it("Rift Valley fever (11588) — Strains only", () => {
    expect(condEnabled(tax({ taxonId: 11588, lineageNames: ["Viruses", "Bunyaviricetes", "Phenuiviridae"], lineageIds: [10239, 11588] }))).toEqual(["strains"]);
  });

  it("Influenza (2955291) — Phylogeny + Strains + Surveillance + Serology + SFVT", () => {
    const manifest: PhyloManifest = { trees: { "2955291": {} } };
    const result = condEnabled(
      tax({
        taxonId: 2955291,
        lineageNames: ["Viruses", "Orthomyxoviridae", "Alphainfluenzavirus influenzae"],
        lineageIds: [10239, 11308, 2955291],
      }),
      manifest,
    );
    expect(result).toEqual(["phylogeny", "strains", "surveillance", "serology", "sfvt"]);
  });

  it("E. coli (562) — bacteria cluster + phylogeny, no viral-only tabs", () => {
    const result = condEnabled(tax({ taxonId: 562, lineageNames: ["Bacteria", "Pseudomonadota"], lineageIds: [2, 562] }));
    expect(result).toEqual(["phylogeny", "amr-phenotypes", "interactions"]);
  });

  it("Mycobacterium genus (1763) — same bacterial set as a species (rank-independent)", () => {
    const result = condEnabled(tax({ taxonId: 1763, taxonRank: "genus", lineageNames: ["Bacteria", "Actinomycetota"], lineageIds: [2, 1763] }));
    expect(result).toEqual(["phylogeny", "amr-phenotypes", "interactions"]);
  });

  it("cellular organisms (131567) — bacterial cluster without phylogeny", () => {
    // The root's scope holds bacteria but its own lineage has no "Bacteria", so Phylogeny would open the viral viewer on a missing tree.
    const result = condEnabled(tax({ taxonId: 131567, taxonRank: "no rank", lineageNames: ["cellular organisms"], lineageIds: [131567] }));
    expect(result).toEqual(["amr-phenotypes", "interactions"]);
  });

  it("Fungi (4751) — baseline only (doc §7.5)", () => {
    expect(condEnabled(tax({ taxonId: 4751, lineageNames: ["Eukaryota", "Fungi"], lineageIds: [2759, 4751] }))).toEqual([]);
  });
});

function resolved(taxon: OrganismTaxonomy): OrganismLandingView[] {
  return resolveTabs(buildTabContext(taxon, null, getCuratedLists()));
}

describe("applyTabAvailability", () => {
  it("disables a baseline tab that is definitely empty and says so", () => {
    const views = applyTabAvailability(resolved(tax({})), {
      experiments: "absent",
    });
    expect(views.find((view) => view.key === "experiments")).toMatchObject({
      enabled: false,
      disabledReason: "No experiments for this taxon.",
    });
  });

  it("leaves a tab enabled when its status is present or unknown", () => {
    const views = applyTabAvailability(resolved(tax({})), {
      experiments: "unknown",
      epitopes: "present",
    });
    expect(views.find((view) => view.key === "experiments")?.enabled).toBe(
      true,
    );
    expect(views.find((view) => view.key === "epitopes")?.enabled).toBe(true);
  });

  it("disables a conditional tab whose policy gate passed but whose data is empty", () => {
    const orthomyxo = tax({ lineageNames: ["Viruses", "Orthomyxoviridae"] });
    const views = applyTabAvailability(resolved(orthomyxo), {
      strains: "absent",
    });
    expect(views.find((view) => view.key === "strains")).toMatchObject({
      enabled: false,
      disabledReason: "No strains for this taxon.",
    });
  });

  it("keeps a policy gate's own reason when the tab is also empty", () => {
    const coronavirus = tax({ lineageNames: ["Viruses", "Coronaviridae"] });
    const views = applyTabAvailability(resolved(coronavirus), {
      strains: "absent",
    });
    expect(views.find((view) => view.key === "strains")).toMatchObject({
      enabled: false,
      disabledReason: "Strains apply to segmented-genome viruses.",
    });
  });

  it("never gates a tab that has no data gate (Genomes, genome-joined tabs)", () => {
    const views = applyTabAvailability(resolved(tax({})), {
      genomes: "absent",
      sequences: "absent",
    });
    expect(views.find((view) => view.key === "genomes")?.enabled).toBe(true);
    expect(views.find((view) => view.key === "sequences")?.enabled).toBe(true);
  });

  it("changes nothing when the availability read failed (null)", () => {
    const views = resolved(tax({}));
    expect(applyTabAvailability(views, null)).toEqual(views);
  });
});

describe("resolveTabs — guides", () => {
  // The quick reference each tab's header help icon opens: what the tab's own
  // rail GUIDE tile opened before the icon moved to the header card.
  const guideByKey: Record<OrganismViewKey, string> = {
    overview: guideUrls.taxonOverview,
    phylogeny: guideUrls.taxonPhylogeny,
    "taxa-tree": guideUrls.taxonomy,
    genomes: guideUrls.genomes,
    "amr-phenotypes": guideUrls.amrPhenotypes,
    sequences: guideUrls.sequences,
    features: guideUrls.features,
    "protein-structures": guideUrls.proteinStructures,
    "domains-and-motifs": guideUrls.domainsAndMotifs,
    epitopes: guideUrls.epitopes,
    experiments: guideUrls.experiments,
    interactions: guideUrls.interactions,
    strains: guideUrls.strains,
    surveillance: guideUrls.surveillance,
    serology: guideUrls.serology,
    sfvt: guideUrls.sfvt,
  };

  it.each(Object.entries(guideByKey))("gives %s its guide", (key, guideUrl) => {
    const view = resolved(tax({})).find((tab) => tab.key === key);
    expect(view?.guideUrl).toBe(guideUrl);
  });

  it("covers every tab, enabled or not", () => {
    const tabs = resolved(tax({ lineageNames: ["Viruses"] }));
    expect(tabs).toHaveLength(Object.keys(guideByKey).length);
    expect(tabs.every((tab) => tab.guideUrl)).toBe(true);
  });

  it("keeps a tab's guide when the data check disables it", () => {
    const views = applyTabAvailability(resolved(tax({})), {
      experiments: "absent",
    });
    expect(views.find((view) => view.key === "experiments")).toMatchObject({
      enabled: false,
      guideUrl: guideUrls.experiments,
    });
  });
});
