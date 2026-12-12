import { render, screen } from "@testing-library/react";

// One stub per lazy root, each rendering its own export name, so a tab is
// checked against the root it must mount and a swapped override fails.
vi.mock("@/components/organisms/taxon-views/lazy-tab-roots", () => {
  const stub = (name: string) =>
    function Stub(props: { resource?: string }) {
      return <div data-testid={name} data-resource={props.resource} />;
    };
  return Object.fromEntries(
    [
      "LazyGenomeResourceCollection",
      "LazyFeatureResourceCollection",
      "LazyStrainResourceCollection",
      "LazyEpitopeResourceCollection",
      "LazyExperimentResourceCollection",
      "LazyExperimentBiosetCollection",
      "LazySerologyResourceCollection",
      "LazySurveillanceResourceCollection",
      "LazyProteinStructureResourceCollection",
      "LazyProteinFeatureResourceCollection",
      "LazyResourceChildCollection",
      "LazyInteractionsSubviewShell",
      "LazyBacterialPhylogenyPanel",
      "LazyViralPhylogenyPanel",
      "LazyTaxonomyTreePanel",
    ].map((name) => [name, stub(name)]),
  );
});

import { buildTaxonViews } from "@/components/organisms/taxon-views";
import { getCuratedLists } from "@/lib/taxon-view/curated-lists";
import { buildTaxonomyConfig } from "../_config";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";

function tax(over: Partial<OrganismTaxonomy>): OrganismTaxonomy {
  return { taxonId: 1, taxonName: "x", taxonRank: "species", lineageNames: [], lineageIds: [], genomes: 0, ...over };
}

function buildItems(taxon: OrganismTaxonomy) {
  return buildTaxonViews({
    config: buildTaxonomyConfig(taxon.taxonId, taxon),
    scope: { kind: "lineage", taxon },
    taxon,
    surface: "taxonomy",
  });
}

describe("buildTaxonomyNavItems", () => {
  it("gives a bacterial taxon a real AMR Phenotypes table, not a placeholder", () => {
    const taxon = tax({ taxonId: 1386, lineageNames: ["Bacteria", "Bacillota"], lineageIds: [2, 1386] });
    const amr = buildItems(taxon).find((i) => i.key === "amr-phenotypes");
    expect(amr).toEqual(expect.objectContaining({ label: "AMR Phenotypes", layout: "fill" }));
    expect(amr?.enabled).toBe(true);
    expect(amr?.Component.name).toBe("AmrPhenotypesView");
  });

  it("evaluates gates across every composite root", () => {
    const fungi = tax({ taxonId: 4751, lineageNames: ["Eukaryota", "Fungi"], lineageIds: [2759, 4751] });
    const influenza = tax({
      taxonId: 2955291,
      lineageNames: ["Viruses", "Orthomyxoviridae", "Alphainfluenzavirus influenzae"],
      lineageIds: [10239, 11308, 2955291],
    });
    const items = buildTaxonViews({
      config: buildTaxonomyConfig(fungi.taxonId, fungi),
      scope: { kind: "composite", displayName: "Composite", roots: [fungi, influenza] },
      taxon: fungi,
      surface: "landing",
    });
    const enabled = new Set(items.filter((item) => item.enabled !== false).map((item) => item.key));

    expect([...enabled]).toEqual(expect.arrayContaining([
      "strains", "surveillance", "serology", "sfvt",
    ]));
  });

  it("enables descendant-specific tabs for an all-organisms composite scope", () => {
    const cellular = tax({ taxonId: 131567, taxonName: "cellular organisms", lineageIds: [1, 131567] });
    const viruses = tax({ taxonId: 10239, taxonName: "Viruses", lineageNames: ["Viruses"], lineageIds: [1, 10239] });
    const items = buildTaxonViews({
      config: buildTaxonomyConfig(cellular.taxonId, cellular),
      scope: { kind: "composite", displayName: "All Organisms", roots: [cellular, viruses] },
      taxon: cellular,
      surface: "landing",
    });
    const enabled = new Set(items.filter((item) => item.enabled !== false).map((item) => item.key));

    expect([...enabled]).toEqual(expect.arrayContaining([
      "strains", "surveillance", "serology", "sfvt", "interactions",
    ]));
  });

  it("injects the real overview component (not a placeholder)", () => {
    const taxon = tax({ lineageNames: ["Bacteria"] });
    const items = buildItems(taxon);
    const overview = items.find((i) => i.key === "overview");
    expect(overview?.Component.name).not.toMatch(/PlaceholderView/);
    expect(overview?.Component.name).toBe("OverviewView");
  });

  it("mounts each data tab's own lazy root", () => {
    const sfvtId = [...getCuratedLists().sfvtTaxonIds][0];
    const taxon = tax({ taxonId: sfvtId, lineageNames: ["Bacteria"], lineageIds: [sfvtId] });
    const items = buildItems(taxon);
    const roots: Record<string, string> = {
      phylogeny: "LazyBacterialPhylogenyPanel",
      genomes: "LazyGenomeResourceCollection",
      features: "LazyFeatureResourceCollection",
      "domains-and-motifs": "LazyProteinFeatureResourceCollection",
      experiments: "LazyExperimentResourceCollection",
      strains: "LazyStrainResourceCollection",
      surveillance: "LazySurveillanceResourceCollection",
      serology: "LazySerologyResourceCollection",
      sfvt: "LazyResourceChildCollection",
      epitopes: "LazyEpitopeResourceCollection",
      interactions: "LazyInteractionsSubviewShell",
    };
    for (const [key, root] of Object.entries(roots)) {
      const item = items.find((i) => i.key === key);
      expect(item, key).toBeDefined();
      if (!item) continue;
      const { unmount } = render(<item.Component />);
      expect(screen.getByTestId(root), key).toBeInTheDocument();
      unmount();
    }

    expect(items.find((item) => item.key === "overview")?.layout).toBeUndefined();
    expect(items.filter((item) => item.key !== "overview")).toEqual(
      expect.arrayContaining([expect.objectContaining({ layout: "fill" })]),
    );
    expect(items.filter((item) => item.key !== "overview").every((item) => item.layout === "fill")).toBe(true);
  });

  it("disables phylogeny only on landing surfaces and preserves a supplied overview", () => {
    const taxon = tax({ taxonId: 2, lineageNames: ["Bacteria"], lineageIds: [2] });
    const OverviewComponent = () => null;
    const options = {
      config: buildTaxonomyConfig(taxon.taxonId, taxon),
      scope: { kind: "lineage" as const, taxon },
      taxon,
      OverviewComponent,
    };

    const taxonomyViews = buildTaxonViews({ ...options, surface: "taxonomy" });
    const landingViews = buildTaxonViews({ ...options, surface: "landing" });

    expect(taxonomyViews.find((item) => item.key === "overview")?.Component).toBe(OverviewComponent);
    expect(taxonomyViews.find((item) => item.key === "phylogeny")?.enabled).not.toBe(false);
    expect(landingViews.find((item) => item.key === "phylogeny")).toMatchObject({
      enabled: false,
      disabledReason: "Phylogeny is available from taxonomy detail pages.",
    });
  });

  it("a landing lists all 16 taxon views, like a taxon page", () => {
    const taxon = tax({ taxonId: 2, lineageNames: ["Bacteria"], lineageIds: [2] });
    const options = {
      config: buildTaxonomyConfig(taxon.taxonId, taxon),
      scope: { kind: "lineage" as const, taxon },
      taxon,
    };

    const taxonomyViews = buildTaxonViews({ ...options, surface: "taxonomy" });
    const landingViews = buildTaxonViews({ ...options, surface: "landing" });

    expect(landingViews).toHaveLength(16);
    expect(landingViews.map((item) => item.key)).toEqual(taxonomyViews.map((item) => item.key));
  });
});
