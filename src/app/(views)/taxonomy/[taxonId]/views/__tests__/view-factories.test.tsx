import { fireEvent, render, screen } from "@testing-library/react";
import type { OrganismTaxonomy } from "@/lib/services/organisms/types";
import { makeStrainsView } from "@/components/organisms/taxon-views/strains";
import { makeSerologyView } from "@/components/organisms/taxon-views/serology";
import { makeSurveillanceView } from "@/components/organisms/taxon-views/surveillance";
import { makeGenomesView } from "@/components/organisms/taxon-views/genomes";
import { makeSequencesView } from "@/components/organisms/taxon-views/sequences";
import { makeAmrPhenotypesView } from "@/components/organisms/taxon-views/amr-phenotypes";
import { makeProteinStructuresView } from "@/components/organisms/taxon-views/protein-structures";
import { makeDomainsAndMotifsView } from "@/components/organisms/taxon-views/domains-and-motifs";
import { makeFeaturesView } from "@/components/organisms/taxon-views/features";
import { makeEpitopesView } from "@/components/organisms/taxon-views/epitopes";
import { makeExperimentsView } from "@/components/organisms/taxon-views/experiments";
import { makeInteractionsView } from "@/components/organisms/taxon-views/interactions";
import { makeSfvtView } from "@/components/organisms/taxon-views/sfvt";

interface FeatureResourceCollectionProps {
  baseRql: string;
  collectionOptions?: { defaultFilters?: unknown };
  enableRowLinks: boolean;
  keywordMode?: "server" | "loaded";
}

function FeatureResourceCollection({
  baseRql,
  collectionOptions,
  enableRowLinks,
  keywordMode,
}: FeatureResourceCollectionProps) {
  return (
    <div
      data-testid="feature-resource-collection"
      data-q={baseRql}
      data-default-filters={JSON.stringify(collectionOptions?.defaultFilters)}
      data-row-links={String(enableRowLinks)}
      data-keyword-mode={keywordMode ?? "loaded"}
    />
  );
}

function ResourceChildCollection({
  resource,
  rql,
  keywordMode,
}: {
  resource: string;
  rql: string;
  keywordMode?: "server" | "loaded";
}) {
  return (
    <div
      data-testid={resource === "bioset" ? "resource-child-collection" : "taxon-data-panel"}
      data-resource={resource}
      data-q={rql}
      data-keyword-mode={keywordMode}
    />
  );
}

vi.mock("@/components/views/resource-child-collection", () => ({
  ResourceChildCollection,
}));

// Synchronous lazy-tab-roots stubs keep these tests on each factory's props;
// Interactions keeps the real shell.
vi.mock("@/components/organisms/taxon-views/lazy-tab-roots", async () => ({
  LazyInteractionsSubviewShell: (
    await import("@/components/interactions/interactions-subview-shell")
  ).InteractionsSubviewShell,
  LazyResourceChildCollection: ResourceChildCollection,
  LazyExperimentBiosetCollection: ({
    baseRql,
    refineHref,
  }: {
    baseRql?: string;
    refineHref?: string;
  }) => (
    <div
      data-testid="experiment-bioset-collection"
      data-q={baseRql}
      data-refine-href={refineHref}
    />
  ),
  LazyExperimentResourceCollection: ({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) => (
    <div
      data-testid="experiment-resource-collection"
      data-q={baseRql}
      data-row-links={String(enableRowLinks)}
      data-keyword-mode={keywordMode ?? "loaded"}
    />
  ),
  LazyEpitopeResourceCollection: ({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) => (
    <div
      data-testid="epitope-resource-collection"
      data-q={baseRql}
      data-row-links={String(enableRowLinks)}
      data-keyword-mode={keywordMode ?? "loaded"}
    />
  ),
  LazySurveillanceResourceCollection: function SurveillanceResourceCollection({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) {
    return (
      <div
        data-testid="surveillance-resource-collection"
        data-q={baseRql}
        data-row-links={String(enableRowLinks)}
        data-keyword-mode={keywordMode ?? "loaded"}
      />
    );
  },
  LazySerologyResourceCollection: function SerologyResourceCollection({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) {
    return (
      <div
        data-testid="serology-resource-collection"
        data-q={baseRql}
        data-row-links={String(enableRowLinks)}
        data-keyword-mode={keywordMode ?? "loaded"}
      />
    );
  },
  LazyStrainResourceCollection: function StrainResourceCollection({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) {
    return (
      <div
        data-testid="strain-resource-collection"
        data-q={baseRql}
        data-row-links={String(enableRowLinks)}
        data-keyword-mode={keywordMode ?? "loaded"}
      />
    );
  },
  LazyProteinStructureResourceCollection:
    function ProteinStructureResourceCollection({
      baseRql,
      keywordMode,
      scopeNarrowing,
    }: {
      baseRql: string;
      keywordMode?: "server" | "loaded";
      scopeNarrowing?: { tab: string };
    }) {
      return (
        <div
          data-testid="protein-structure-resource-collection"
          data-q={baseRql}
          data-keyword-mode={keywordMode ?? "loaded"}
          data-narrowing-tab={scopeNarrowing?.tab}
        />
      );
    },
  LazyProteinFeatureResourceCollection: function ProteinFeatureResourceCollection({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) {
    return (
      <div
        data-testid="protein-feature-resource-collection"
        data-q={baseRql}
        data-row-links={String(enableRowLinks)}
        data-keyword-mode={keywordMode ?? "loaded"}
      />
    );
  },
  LazyFeatureResourceCollection: FeatureResourceCollection,
  LazyGenomeResourceCollection: ({
    baseRql,
    enableRowLinks,
    keywordMode,
  }: {
    baseRql: string;
    enableRowLinks: boolean;
    keywordMode?: "server" | "loaded";
  }) => (
    <div
      data-testid="genome-resource-collection"
      data-q={baseRql}
      data-row-links={String(enableRowLinks)}
      data-keyword-mode={keywordMode ?? "loaded"}
    />
  ),
}));

const fakeTaxon: OrganismTaxonomy = {
  taxonId: 1234,
  taxonName: "Test Virus",
  lineageIds: [1234, 10239],
  lineageNames: ["Test Virus", "Viruses"],
  taxonRank: "species",
  genomes: null,
};
const scope = { kind: "lineage" as const, taxon: fakeTaxon };
const compositeScope = {
  kind: "composite" as const,
  displayName: "All Organisms",
  roots: [
    { ...fakeTaxon, taxonId: 131567, taxonName: "cellular organisms" },
    { ...fakeTaxon, taxonId: 10239, taxonName: "Viruses" },
  ],
};
const compositeClause =
  "or(eq(taxon_lineage_ids,131567),eq(taxon_lineage_ids,10239))";

describe("makeStrainsView", () => {
  it("renders the shared Strain collection with taxon scope", () => {
    const StrainsView = makeStrainsView({ scope });
    render(<StrainsView />);
    const panel = screen.getByTestId("strain-resource-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeSerologyView", () => {
  it("renders the shared Serology collection with taxon scope", () => {
    const SerologyView = makeSerologyView({ scope });
    render(<SerologyView />);
    const panel = screen.getByTestId("serology-resource-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeGenomesView", () => {
  it("renders the shared Genome collection with taxon scope, less Deprecated genomes", () => {
    const GenomesView = makeGenomesView({ scope });
    const { getByTestId } = render(<GenomesView />);
    const collection = getByTestId("genome-resource-collection");
    expect(collection).toHaveAttribute(
      "data-q",
      "and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated))",
    );
    expect(collection).toHaveAttribute("data-row-links", "true");
    expect(collection).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeSequencesView", () => {
  it("renders the shared collection with the genome_sequence cross-core join query", () => {
    // genome_sequence has no taxon_lineage_ids field, so it must join to the
    // genome core; assert the join fragments, not just "1234".
    const SequencesView = makeSequencesView({ scope });
    const { getByTestId } = render(<SequencesView />);
    const panel = getByTestId("taxon-data-panel");
    expect(panel).toHaveAttribute("data-resource", "genome_sequence");
    const q = panel.getAttribute("data-q") ?? "";
    expect(q).toContain("eq(genome_id,*)");
    expect(q).toContain(
      "genome(and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated)))",
    );
  });
});

describe("makeAmrPhenotypesView", () => {
  it("scopes genome_amr through the genome join, less Deprecated genomes, as legacy's taxon AMR tab does", () => {
    // genome_amr has no taxon_lineage_ids, so a direct lineage filter would
    // miss descendants' phenotypes.
    const AmrPhenotypesView = makeAmrPhenotypesView({ scope });
    const { getByTestId } = render(<AmrPhenotypesView />);
    const panel = getByTestId("taxon-data-panel");
    expect(panel).toHaveAttribute("data-resource", "genome_amr");
    expect(panel).toHaveAttribute(
      "data-q",
      "and(eq(genome_id,*),genome(and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated))))",
    );
  });
});

describe("makeProteinStructuresView", () => {
  it("renders the shared collection with the protein_structure cross-core join query", () => {
    const ProteinStructuresView = makeProteinStructuresView({ scope });
    const { getByTestId } = render(<ProteinStructuresView />);
    const panel = getByTestId("protein-structure-resource-collection");
    const q = panel.getAttribute("data-q") ?? "";
    expect(q).toContain("eq(genome_id,*)");
    expect(q).toContain(
      "genome(and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated)))",
    );
  });

  it("offers narrower taxa on this same tab when the scope is too broad", () => {
    const ProteinStructuresView = makeProteinStructuresView({ scope });
    const { getByTestId } = render(<ProteinStructuresView />);
    expect(
      getByTestId("protein-structure-resource-collection"),
    ).toHaveAttribute("data-narrowing-tab", "protein-structures");
  });
});

describe("makeDomainsAndMotifsView", () => {
  it("renders the shared collection with the exact cross-core scope", () => {
    const DomainsAndMotifsView = makeDomainsAndMotifsView({ scope });
    const { getByTestId } = render(<DomainsAndMotifsView />);
    const collection = getByTestId("protein-feature-resource-collection");
    expect(collection).toHaveAttribute(
      "data-q",
      "and(eq(genome_id,*),genome(eq(taxon_lineage_ids,1234)))",
    );
    expect(collection.getAttribute("data-q")).not.toContain("Deprecated");
    expect(collection).toHaveAttribute("data-row-links", "false");
    expect(collection).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeFeaturesView", () => {
  it("renders the shared Feature collection with the descendant-taxon query", () => {
    const FeaturesView = makeFeaturesView({ scope });
    render(<FeaturesView />);
    const panel = screen.getByTestId("feature-resource-collection");
    expect(panel).toHaveAttribute(
      "data-q",
      "and(eq(genome_id,*),genome(and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated))))",
    );
    // Every annotation source: the tab has no annotation default (an empty one,
    // so a bookmarked `annotation=*` still reads as "cleared"), so it lists what
    // the overview's CDS tile counts (DXKBCORE-362). Legacy opened on PATRIC;
    // `taxonFeaturesCollectionOptions` says how to restore that.
    expect(panel).toHaveAttribute(
      "data-default-filters",
      JSON.stringify({ annotation: [] }),
    );
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeEpitopesView", () => {
  it("renders the shared Epitope collection with taxon scope", () => {
    const EpitopesView = makeEpitopesView({ scope });
    const { getByTestId } = render(<EpitopesView />);
    const panel = getByTestId("epitope-resource-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeSurveillanceView", () => {
  it("renders the shared Surveillance collection with taxon scope", () => {
    const SurveillanceView = makeSurveillanceView({ scope });
    render(<SurveillanceView />);
    const panel = screen.getByTestId("surveillance-resource-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });
});

describe("makeExperimentsView", () => {
  it("renders the shared Experiment collection with taxon scope", () => {
    const ExperimentsView = makeExperimentsView({ scope });
    render(<ExperimentsView />);
    const panel = screen.getByTestId("experiment-resource-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute("data-row-links", "false");
    expect(panel).toHaveAttribute("data-keyword-mode", "loaded");
  });

  it("scopes the Biosets tab through the taxon's experiments, never a genome join", () => {
    const ExperimentsView = makeExperimentsView({ scope });
    render(<ExperimentsView />);

    fireEvent.click(screen.getByRole("tab", { name: "Biosets" }));

    // Bioset records have no genome_id or taxon fields; the lineage clause
    // selects experiments, whose exp_ids select the Biosets.
    const panel = screen.getByTestId("experiment-bioset-collection");
    expect(panel).toHaveAttribute("data-q", "eq(taxon_lineage_ids,1234)");
    expect(panel).toHaveAttribute(
      "data-refine-href",
      "/experiment?rql=eq(taxon_lineage_ids,1234)",
    );
  });
});

describe("composite scope queries", () => {
  it.each([
    [
      "genome",
      makeGenomesView,
      `and(${compositeClause},ne(genome_status,Deprecated))`,
    ],
    [
      "genome_sequence",
      makeSequencesView,
      `and(eq(genome_id,*),genome(and(${compositeClause},ne(genome_status,Deprecated))))`,
    ],
    [
      "genome_amr",
      makeAmrPhenotypesView,
      `and(eq(genome_id,*),genome(and(${compositeClause},ne(genome_status,Deprecated))))`,
    ],
    [
      "protein_structure",
      makeProteinStructuresView,
      `and(eq(genome_id,*),genome(and(${compositeClause},ne(genome_status,Deprecated))))`,
    ],
    [
      "protein_feature",
      makeDomainsAndMotifsView,
      `and(eq(genome_id,*),genome(${compositeClause}))`,
    ],
    [
      "genome_feature",
      makeFeaturesView,
      `and(eq(genome_id,*),genome(and(${compositeClause},ne(genome_status,Deprecated))))`,
    ],
    ["strain", makeStrainsView, compositeClause],
    ["surveillance", makeSurveillanceView, compositeClause],
    ["serology", makeSerologyView, compositeClause],
    ["epitope", makeEpitopesView, compositeClause],
  ])("builds the exact %s query", (resource, makeView, expectedQuery) => {
    const View = makeView({ scope: compositeScope });
    render(<View />);

    if (
      resource === "genome" ||
      resource === "genome_feature" ||
      resource === "epitope" ||
      resource === "protein_feature" ||
      resource === "protein_structure" ||
      resource === "strain" ||
      resource === "surveillance" ||
      resource === "serology"
    ) {
      const testId =
        resource === "genome_feature"
          ? "feature-resource-collection"
          : resource === "protein_feature"
          ? "protein-feature-resource-collection"
          : resource === "protein_structure"
            ? "protein-structure-resource-collection"
            : `${resource}-resource-collection`;
      expect(screen.getByTestId(testId)).toHaveAttribute(
        "data-q",
        expectedQuery,
      );
      return;
    }
    expect(screen.getByTestId("taxon-data-panel")).toHaveAttribute(
      "data-resource",
      resource,
    );
    expect(screen.getByTestId("taxon-data-panel")).toHaveAttribute(
      "data-q",
      expectedQuery,
    );
  });

  it("queries every curated SFVT cohort for a composite containing the Viruses root", () => {
    const View = makeSfvtView({
      scope: compositeScope,
      sfvtTaxonIds: new Set([12637, 2955291]),
    });
    render(<View />);

    expect(screen.getByTestId("taxon-data-panel")).toHaveAttribute(
      "data-q",
      "in(taxon_id,(12637,11320))",
    );
  });

  it("queries only SFVT cohorts represented by composite roots", () => {
    const scope = {
      kind: "composite" as const,
      displayName: "Fungi and Influenza",
      roots: [
        { ...fakeTaxon, taxonId: 4751, lineageIds: [2759, 4751] },
        { ...fakeTaxon, taxonId: 2955291, lineageIds: [10239, 11308, 2955291] },
      ],
    };
    const View = makeSfvtView({
      scope,
      sfvtTaxonIds: new Set([12637, 2955291]),
    });
    render(<View />);

    expect(screen.getByTestId("taxon-data-panel")).toHaveAttribute(
      "data-q",
      "eq(taxon_id,11320)",
    );
  });

  it("excludes remapped cohorts removed from the curated set", () => {
    const scope = {
      kind: "composite" as const,
      displayName: "Dengue and Influenza",
      roots: [
        { ...fakeTaxon, taxonId: 12637, lineageIds: [10239, 12637] },
        { ...fakeTaxon, taxonId: 2955291, lineageIds: [10239, 11308, 2955291] },
      ],
    };
    const View = makeSfvtView({ scope, sfvtTaxonIds: new Set([12637]) });
    render(<View />);

    expect(screen.getByTestId("taxon-data-panel")).toHaveAttribute(
      "data-q",
      "eq(taxon_id,12637)",
    );
  });

  it.each([
    ["a lineage taxon", scope],
    [
      "a composite without the Viruses root",
      {
        kind: "composite" as const,
        displayName: "Fungi",
        roots: [{ ...fakeTaxon, taxonId: 4751, lineageIds: [2759, 4751] }],
      },
    ],
  ])(
    "shows no sequence feature table when %s resolves to no curated SFVT cohort",
    (_name, noCohortScope) => {
      const View = makeSfvtView({
        scope: noCohortScope,
        sfvtTaxonIds: new Set([12637, 2955291]),
      });
      const { container } = render(<View />);

      expect(screen.queryByTestId("taxon-data-panel")).toBeNull();
      expect(container).toBeEmptyDOMElement();
    },
  );

  it("applies the composite clause to experiments", () => {
    const View = makeExperimentsView({ scope: compositeScope });
    render(<View />);
    expect(screen.getByTestId("experiment-resource-collection")).toHaveAttribute(
      "data-q",
      compositeClause,
    );
  });
});

describe("makeInteractionsView", () => {
  it("renders the shared collection with the ppi cross-core join query", () => {
    const InteractionsView = makeInteractionsView({ scope });
    const { getByTestId } = render(<InteractionsView />);
    const panel = getByTestId("taxon-data-panel");
    expect(panel).toHaveAttribute("data-resource", "ppi");
    // Evidence is the Interactions tab's facet, not part of the scope.
    expect(panel.getAttribute("data-q")).toBe(
      "and(eq(genome_id_a,*),genome(to(genome_id_a),and(eq(taxon_lineage_ids,1234),ne(genome_status,Deprecated))))",
    );
  });
});
