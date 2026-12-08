import { render, screen } from "@testing-library/react";
import { featureListDefaultFilters } from "@/lib/feature-view";
import { proteinFeatureRql } from "@/lib/views/child-resources";
import { GenomeCollection } from "../genome-collection";
import type { CollectionState } from "@/lib/views/collection-state";

interface ShellProps {
  viewLabel: string;
  title: string;
  layout: string;
  activeTab: string;
  defaultTab: string;
  tabs: {
    key: string;
    label: string;
    enabled?: boolean;
    disabledReason?: string;
  }[];
  children: React.ReactNode;
}

interface ChildProps {
  resource: string;
  label: string;
  idField: string;
  rql: string;
  defaultSort: string;
  unsortedOrder?: unknown;
  defaultFilters?: unknown;
  serverKeywordMode?: string;
  columns?: unknown;
  profile?: unknown;
  keywordMode?: string;
  urlKey?: string;
}

interface GenomeProps {
  baseRql?: string;
  keywordMode?: string;
  serverKeywordMode?: string;
}

const { childProps, downloadScopes, genomeProps, searchParams, shellProps } =
  vi.hoisted(() => {
    // The download-name scope each collection mock rendered under.
    const scopes: { genome?: unknown; child?: unknown } = {};
    return {
      childProps: { current: null as ChildProps | null },
      downloadScopes: scopes,
      genomeProps: { current: null as GenomeProps | null },
      searchParams: {
        current: new URLSearchParams("rql=in(genome_id,(1.1,1.2))"),
      },
      shellProps: { current: null as ShellProps | null },
    };
  });

vi.mock("next/navigation", () => ({
  usePathname: () => "/genome",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => searchParams.current,
}));
vi.mock("@tanstack/react-hotkeys", () => ({ useHotkey: vi.fn() }));
vi.mock("@/components/views/entity-view-shell", () => ({
  EntityViewShell: (props: ShellProps) => {
    shellProps.current = props;
    return (
      <div>
        {props.tabs.map((tab) => (
          <button key={tab.key} disabled={tab.enabled === false}>
            {tab.label}
          </button>
        ))}
        <span data-testid="active-tab">{props.activeTab}</span>
        {props.children}
      </div>
    );
  },
}));
vi.mock("@/components/views/genome-resource-collection", async () => {
  const { useDownloadNameScope } = await import(
    "@/components/views/download-name-scope"
  );
  return {
    GenomeResourceCollection: (props: GenomeProps) => {
      downloadScopes.genome = useDownloadNameScope();
      genomeProps.current = props;
      return <div>Genome rows</div>;
    },
  };
});
vi.mock("@/components/views/feature-resource-collection", () => ({
  FeatureResourceCollection: ({ baseRql }: { baseRql: string }) => (
    <div data-testid="feature-rql">{baseRql}</div>
  ),
}));
vi.mock("@/components/views/protein-feature-resource-collection", () => ({
  ProteinFeatureResourceCollection: () => <div>Domain rows</div>,
}));
vi.mock("@/components/views/protein-structure-resource-collection", () => ({
  ProteinStructureResourceCollection: () => <div>Structure rows</div>,
}));
vi.mock("@/components/views/resource-child-collection", async () => {
  const { useDownloadNameScope } = await import(
    "@/components/views/download-name-scope"
  );
  return {
    ResourceChildCollection: (props: ChildProps) => {
      downloadScopes.child = useDownloadNameScope();
      childProps.current = props;
      return (
        <div
          data-testid="child-collection"
          data-keyword-mode={props.keywordMode}
        >
          {props.rql}
        </div>
      );
    },
  };
});

const initialState: CollectionState = {
  rql: "in(genome_id,(1.1,1.2))",
  filters: {},
  page: 1,
  sort: "unsorted",
};

const legacyGridOrder = {
  field: "genome_name",
  direction: "asc",
  then: [
    { field: "accession", direction: "asc" },
    { field: "start", direction: "asc" },
  ],
};

const recentScope =
  "and(gt(completion_date,NOW-1YEARS),ne(genome_status,Deprecated))";

describe("GenomeCollection", () => {
  beforeEach(() => {
    childProps.current = null;
    downloadScopes.genome = undefined;
    downloadScopes.child = undefined;
    genomeProps.current = null;
    shellProps.current = null;
    searchParams.current = new URLSearchParams("rql=in(genome_id,(1.1,1.2))");
  });

  it("hands the view shell the tab set it owns and defaults to Genomes", () => {
    searchParams.current = new URLSearchParams("rql=in(genome_id,(1.1,1.2))");

    render(<GenomeCollection initialState={initialState} />);

    expect(shellProps.current).toEqual(
      expect.objectContaining({
        viewLabel: "Genome View",
        title: "Genomes",
        layout: "fill",
        activeTab: "genomes",
        defaultTab: "genomes",
      }),
    );
    expect(
      shellProps.current?.tabs.map((tab) => [tab.key, tab.enabled !== false]),
    ).toEqual([
      ["overview", true],
      ["strains", true],
      ["genomes", true],
      ["amr", true],
      ["sequences", true],
      ["features", true],
      ["proteins", true],
      ["structures", true],
      ["domains", true],
      ["epitopes", false],
      ["surveillance", false],
      ["serology", false],
    ]);
  });

  it("names the related tabs' downloads after the list's query, and not the genome table's", () => {
    const listState: CollectionState = {
      filters: { isolation_country: ["China"] },
      refine: "coli",
      rql: "in(genome_id,(1.1,1.2))",
      page: 1,
      sort: "unsorted",
    };
    searchParams.current = new URLSearchParams(
      "isolation_country=China&refine=coli&rql=in(genome_id,(1.1,1.2))&tab=sequences",
    );
    const { unmount } = render(<GenomeCollection initialState={listState} />);

    expect(downloadScopes.child).toEqual({
      outer: {
        filters: { isolation_country: ["China"] },
        keyword: "coli",
        customQuery: true,
      },
    });
    unmount();

    searchParams.current = new URLSearchParams(
      "isolation_country=China&refine=coli&rql=in(genome_id,(1.1,1.2))",
    );
    render(<GenomeCollection initialState={listState} />);

    expect(downloadScopes.genome).toEqual({});
  });

  it("names the related tabs' downloads after the list's keyword and its refinement together", () => {
    searchParams.current = new URLSearchParams(
      "keyword=coli&refine=kinase&tab=sequences",
    );
    render(
      <GenomeCollection
        initialState={{
          keyword: "coli",
          refine: "kinase",
          filters: {},
          page: 1,
          sort: "unsorted",
        }}
      />,
    );

    expect(downloadScopes.child).toEqual({
      outer: { filters: {}, keyword: "coli kinase", customQuery: false },
    });
  });

  it("opens an id-list link with no tab on the Genomes tab", () => {
    // The GENOMES selection action and a genome group's View link both
    // build /genome?rql=in(genome_id,(...)) with no tab param.
    searchParams.current = new URLSearchParams("rql=in(genome_id,(1.1,2.2))");

    render(
      <GenomeCollection
        initialState={{ ...initialState, rql: "in(genome_id,(1.1,2.2))" }}
      />,
    );

    expect(screen.getByTestId("active-tab")).toHaveTextContent("genomes");
    expect(genomeProps.current).not.toBeNull();
    expect(childProps.current).toBeNull();
  });

  it("falls back to the Genomes tab for a disabled or unknown tab", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=epitopes",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(screen.getByTestId("active-tab")).toHaveTextContent("genomes");
    expect(childProps.current).toBeNull();
  });

  it("shows the page's overview in a scrolling region on the Overview tab", () => {
    searchParams.current = new URLSearchParams("keyword=pseudomonas&tab=overview");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "pseudomonas",
        }}
        overview={<div>Genome overview</div>}
      />,
    );

    expect(screen.getByTestId("active-tab")).toHaveTextContent("overview");
    expect(screen.getByText("Genome overview")).toBeInTheDocument();
    expect(shellProps.current?.layout).toBe("scroll");
    expect(genomeProps.current).toBeNull();
  });

  it("keeps the Overview tab off a list of private genomes", () => {
    searchParams.current = new URLSearchParams("public=false&tab=overview");

    render(
      <GenomeCollection
        initialState={{ filters: { public: ["false"] }, page: 1, sort: "unsorted" }}
        overview={<div>Genome overview</div>}
      />,
    );

    expect(screen.getByRole("button", { name: "Overview" })).toBeDisabled();
    expect(screen.getByTestId("active-tab")).toHaveTextContent("genomes");
    expect(screen.queryByText("Genome overview")).not.toBeInTheDocument();
    expect(
      shellProps.current?.tabs.find((tab) => tab.key === "overview")
        ?.disabledReason,
    ).toMatch(/public genomes/);
  });

  it("explains why a taxon-scoped tab is unavailable for a genome-only query", () => {
    render(<GenomeCollection initialState={initialState} />);

    const epitopes = shellProps.current?.tabs.find(
      (tab) => tab.key === "epitopes",
    );
    expect(epitopes?.enabled).toBe(false);
    expect(epitopes?.disabledReason).toMatch(
      /Epitopes records have no genome ID/,
    );
  });

  it("joins the Strains tab to the selected genomes through genome_ids", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=strains",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(screen.getByTestId("active-tab")).toHaveTextContent("strains");
    expect(childProps.current).toEqual(
      expect.objectContaining({
        resource: "strain",
        rql: "and(eq(genome_ids,*),genome(to(genome_ids),in(genome_id,(1.1,1.2))))",
        serverKeywordMode: "exact",
      }),
    );
  });

  it("runs a keyword search's clause on the Strains collection, as legacy does", () => {
    searchParams.current = new URLSearchParams("keyword=influenza&tab=strains");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "influenza",
        }}
      />,
    );

    expect(childProps.current?.rql).toBe("keyword(influenza)");
  });

  it.each([
    ["epitopes", "epitope", "eq(epitope_id,*)"],
    ["surveillance", "surveillance", "eq(id,*)"],
    ["serology", "serology", "eq(id,*)"],
  ])("lists the whole %s collection on a bare URL", (tab, resource, rql) => {
    searchParams.current = new URLSearchParams(`tab=${tab}`);

    render(
      <GenomeCollection
        initialState={{ filters: {}, page: 1, sort: "unsorted" }}
      />,
    );

    expect(screen.getByTestId("active-tab")).toHaveTextContent(tab);
    expect(childProps.current).toEqual(
      expect.objectContaining({ resource, rql }),
    );
  });

  it.each(["epitopes", "surveillance", "serology"])(
    "runs the keyword and taxon parts of the query on the %s collection",
    (tab) => {
      searchParams.current = new URLSearchParams(
        `keyword=pseudomonas&taxon_id=286&tab=${tab}`,
      );

      render(
        <GenomeCollection
          initialState={{
            filters: { taxon_id: ["286"] },
            page: 1,
            sort: "unsorted",
            keyword: "pseudomonas",
          }}
        />,
      );

      expect(screen.getByTestId("active-tab")).toHaveTextContent(tab);
      expect(childProps.current?.rql).toBe(
        "and(eq(taxon_lineage_ids,286),keyword(pseudomonas))",
      );
    },
  );

  it("scopes a related tab to the selected genome query", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=sequences",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(screen.getByTestId("active-tab")).toHaveTextContent("sequences");
    expect(childProps.current?.rql).toBe(
      "and(eq(genome_id,*),genome(in(genome_id,(1.1,1.2))))",
    );
  });

  it.each([
    ["sequences", "eq(sequence_id,*)"],
    ["amr", "eq(id,*)"],
    ["features", "eq(feature_id,*)"],
    ["proteins", proteinFeatureRql],
    ["structures", "eq(pdb_id,*)"],
    ["domains", "eq(id,*)"],
  ])("lists the whole %s collection on a bare URL, as legacy does", (tab, rql) => {
    // Each collection's own match-all: the Data API rejects an empty query once
    // a sort or facet is added.
    searchParams.current = new URLSearchParams(`tab=${tab}`);

    render(
      <GenomeCollection
        initialState={{ filters: {}, page: 1, sort: "unsorted" }}
      />,
    );

    expect(screen.getByTestId("active-tab")).toHaveTextContent(tab);
    expect(childProps.current?.rql).toBe(rql);
  });

  it("runs a keyword search's own clause on the related collection", () => {
    searchParams.current = new URLSearchParams("keyword=Dnak&tab=sequences");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "Dnak",
        }}
      />,
    );

    // Legacy passes its query straight to each tab's collection, not through a
    // genome() join.
    expect(childProps.current?.rql).toBe("keyword(Dnak)");
  });

  it("keeps the recent-genomes default on the bare list's Genomes tab", () => {
    searchParams.current = new URLSearchParams("");

    render(
      <GenomeCollection
        initialState={{ filters: {}, page: 1, sort: "unsorted" }}
      />,
    );

    expect(genomeProps.current?.baseRql).toBe(recentScope);
  });

  it("searches genomes with legacy GenomeList's exact keyword", () => {
    searchParams.current = new URLSearchParams("keyword=coli");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "coli",
        }}
      />,
    );

    // keyword(coli) matches 134,274 genomes, as on legacy; keyword(coli*)
    // matched 137,836.
    expect(genomeProps.current).toEqual(
      expect.objectContaining({
        baseRql: "ne(genome_status,Deprecated)",
        keywordMode: "refine",
        serverKeywordMode: "exact",
      }),
    );
  });

  it("adds the shared protein predicate to a keyword search's Proteins tab", () => {
    searchParams.current = new URLSearchParams("keyword=Dnak&tab=proteins");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "Dnak",
        }}
      />,
    );

    expect(childProps.current?.rql).toBe(
      `and(keyword(Dnak),${proteinFeatureRql})`,
    );
  });

  it("gives a keyword search's Features tab legacy's removable PATRIC default and relevance order", () => {
    // Legacy's global search opens GenomeList with #defaultSort=-score, which
    // its Features tab inherits.
    searchParams.current = new URLSearchParams("keyword=Dnak&tab=features");

    render(
      <GenomeCollection
        initialState={{
          filters: {},
          page: 1,
          sort: "unsorted",
          keyword: "Dnak",
        }}
      />,
    );

    expect(childProps.current).toEqual(
      expect.objectContaining({
        resource: "genome_feature",
        rql: "keyword(Dnak)",
        defaultFilters: featureListDefaultFilters,
        defaultSort: "unsorted",
      }),
    );
    expect(childProps.current?.unsortedOrder).toBeUndefined();
  });

  it.each([
    ["features", undefined],
    ["proteins", undefined],
    ["features", "   "],
    ["proteins", '""'],
  ])(
    "orders the %s tab as legacy's grid does when no keyword search drives the list (keyword %j)",
    (tab, keyword) => {
      searchParams.current = new URLSearchParams(`tab=${tab}`);

      render(
        <GenomeCollection
          initialState={{ filters: {}, page: 1, sort: "unsorted", keyword }}
        />,
      );

      expect(childProps.current).toEqual(
        expect.objectContaining({
          defaultSort: "unsorted",
          unsortedOrder: legacyGridOrder,
        }),
      );
    },
  );

  it("keeps a keyword search's Proteins tab in relevance order with no default filter", () => {
    searchParams.current = new URLSearchParams("keyword=Dnak&tab=proteins");

    render(
      <GenomeCollection
        initialState={{ filters: {}, page: 1, sort: "unsorted", keyword: "Dnak" }}
      />,
    );

    expect(childProps.current?.defaultSort).toBe("unsorted");
    expect(childProps.current?.unsortedOrder).toBeUndefined();
    expect(childProps.current?.defaultFilters).toBeUndefined();
  });

  it("uses the shared protein predicate on the Proteins tab", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=proteins",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(childProps.current?.rql).toBe(
      "and(eq(genome_id,*),genome(in(genome_id,(1.1,1.2))),and(or(eq(feature_type,CDS),eq(feature_type,mat_peptide)),eq(annotation,PATRIC)))",
    );
    expect(childProps.current?.rql).toContain(proteinFeatureRql);
  });

  it("leaves the Features tab unconstrained by feature type", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=features",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(childProps.current?.rql).toBe(
      "and(eq(genome_id,*),genome(in(genome_id,(1.1,1.2))))",
    );
  });

  it("defers to the canonical protein-structure profile on the Structures tab", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=structures",
    );

    render(<GenomeCollection initialState={initialState} />);

    // `protein_structure` gets its detail fields, facets and row links from
    // ResourceChildCollection's profile, so no override.
    expect(childProps.current).toEqual(
      expect.objectContaining({
        resource: "protein_structure",
        label: "Protein Structures",
        idField: "pdb_id",
        defaultSort: "unsorted",
        rql: "and(eq(genome_id,*),genome(in(genome_id,(1.1,1.2))))",
      }),
    );
    expect(childProps.current?.columns).toBeUndefined();
    expect(childProps.current?.profile).toBeUndefined();
  });

  it("lists the listed genomes' AMR phenotypes through the genome join", () => {
    searchParams.current = new URLSearchParams(
      "rql=in(genome_id,(1.1,1.2))&tab=amr",
    );

    render(<GenomeCollection initialState={initialState} />);

    expect(childProps.current).toEqual(
      expect.objectContaining({
        urlKey: "amr",
        resource: "genome_amr",
        label: "AMR Phenotypes",
        idField: "id",
        defaultSort: "unsorted",
        keywordMode: "server",
        serverKeywordMode: "exact",
        rql: "and(eq(genome_id,*),genome(in(genome_id,(1.1,1.2))))",
      }),
    );
    expect(childProps.current?.columns).toBeUndefined();
  });

  it.each(["sequences", "features", "proteins", "structures", "domains"])(
    "sends the %s tab's own keyword exact, as legacy does",
    (tab) => {
      // The in-tab keyword box would otherwise add a token-prefix
      // keyword(gyrA*) beside the exact keyword(Dnak).
      searchParams.current = new URLSearchParams(
        `keyword=Dnak&tab=${tab}`,
      );

      render(
        <GenomeCollection
          initialState={{
            filters: {},
            page: 1,
            sort: "unsorted",
            keyword: "Dnak",
          }}
        />,
      );

      expect(childProps.current?.serverKeywordMode).toBe("exact");
    },
  );

  it.each(["sequences", "features", "proteins", "domains", "structures"])(
    "searches all pages of the %s tab on the server",
    (tab) => {
      searchParams.current = new URLSearchParams(
        `rql=in(genome_id,(1.1,1.2))&tab=${tab}`,
      );

      render(<GenomeCollection initialState={initialState} />);

      expect(screen.getByTestId("child-collection")).toHaveAttribute(
        "data-keyword-mode",
        "server",
      );
    },
  );
});
