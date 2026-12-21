import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubNumberLocale } from "@/test-helpers/number-locale";
import { InfoPanel } from "../info-panel";

describe("InfoPanel on the search pages", () => {
  describe("loading state", () => {
    it("shows loading indicator when a single row is selected and data is loading", () => {
      render(
        <InfoPanel selectedIds={["genome-1"]} activeTab="genome" isLoading />,
      );
      expect(screen.getByText("Loading...")).toBeInTheDocument();
    });

    it("does not show loading indicator when multiple rows are selected", () => {
      render(
        <InfoPanel
          selectedIds={["genome-1", "genome-2"]}
          activeTab="genome"
          isLoading
        />,
      );
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
    });
  });

  describe("multi-selection display", () => {
    it("shows selected count when more than one row is selected", () => {
      render(
        <InfoPanel selectedIds={["genome-1", "genome-2"]} activeTab="genome" />,
      );
      expect(screen.getByText("2 rows selected")).toBeInTheDocument();
    });

    it("shows all-pages-selected message when isAllPagesSelected and totalItems are set", () => {
      render(
        <InfoPanel
          selectedIds={["genome-1", "genome-2"]}
          activeTab="genome"
          isAllPagesSelected
          totalItems={5000}
        />,
      );
      expect(screen.getByText("All 5,000 rows selected")).toBeInTheDocument();
    });

    it("writes the all-pages count as the grids do, whatever the browser's locale", () => {
      stubNumberLocale("de-DE");
      render(
        <InfoPanel
          selectedIds={["genome-1", "genome-2"]}
          activeTab="genome"
          isAllPagesSelected
          totalItems={5000}
        />,
      );
      expect(screen.getByText("All 5,000 rows selected")).toBeInTheDocument();
    });

    it("falls back to count when isAllPagesSelected is true but totalItems is 0", () => {
      render(
        <InfoPanel
          selectedIds={["genome-1", "genome-2"]}
          activeTab="genome"
          isAllPagesSelected
          totalItems={0}
        />,
      );
      expect(screen.getByText("2 rows selected")).toBeInTheDocument();
    });

    it("writes a large selection count as the grids do, whatever the browser's locale", () => {
      stubNumberLocale("de-DE");
      const selectedIds = Array.from(
        { length: 10_000 },
        (_, index) => `genome-${String(index)}`,
      );
      render(<InfoPanel selectedIds={selectedIds} activeTab="genome" />);
      expect(screen.getByText("10,000 rows selected")).toBeInTheDocument();
    });

    it("formats a linked number whether or not its link resolves (DXKBCORE-407)", () => {
      const { unmount } = render(
        <InfoPanel
          selectedIds={["genome-1"]}
          activeTab="genome"
          selectedRow={{ genome_id: "83332.12", contigs: 1200, gc_content: 65.6123 }}
        />,
      );
      expect(screen.getByRole("link", { name: "1,200" })).toHaveAttribute(
        "href",
        "/genome/83332.12?tab=sequences",
      );
      expect(screen.getByText("65.61")).toBeInTheDocument();
      unmount();

      // No genome_id: the Contigs link template cannot resolve, so it is text.
      render(
        <InfoPanel
          selectedIds={["genome-1"]}
          activeTab="genome"
          selectedRow={{ genome_name: "No ID", contigs: 1200 }}
        />,
      );
      expect(screen.queryByRole("link", { name: "1,200" })).toBeNull();
      expect(screen.getByText("1,200")).toBeInTheDocument();
    });

    it("renders Strain genome IDs and segment accessions as individual links", () => {
      render(
        <InfoPanel
          selectedIds={["strain-row-1"]}
          activeTab="strain"
          selectedRow={{
            id: "strain-row-1",
            strain: "A/test/1/2024",
            genome_ids: ["100.1", "100/2"],
            "4_ha": ["CY000001", "CY000002"],
            s: ["S000001"],
          }}
        />,
      );

      expect(screen.getByRole("link", { name: "100.1" })).toHaveAttribute(
        "href",
        "/genome/100.1",
      );
      expect(screen.getByRole("link", { name: "100/2" })).toHaveAttribute(
        "href",
        "/genome/100%2F2",
      );
      expect(screen.getByRole("link", { name: "CY000001" })).toHaveAttribute(
        "href",
        "https://www.ncbi.nlm.nih.gov/nuccore/CY000001",
      );
      expect(screen.getByRole("link", { name: "CY000002" })).toHaveAttribute(
        "rel",
        "noopener noreferrer",
      );
      expect(screen.getByRole("link", { name: "S000001" })).toHaveAttribute(
        "href",
        "https://www.ncbi.nlm.nih.gov/nuccore/S000001",
      );
    });

    it("does not warn when strain link arrays contain duplicate IDs", () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      render(
        <InfoPanel
          selectedIds={["strain-row-1"]}
          activeTab="strain"
          selectedRow={{
            id: "strain-row-1",
            strain: "A/test/1/2024",
            genome_ids: ["100.1", "100.1"],
            "4_ha": ["CY000001", "CY000001"],
          }}
        />,
      );

      expect(screen.getAllByRole("link", { name: "100.1" })).toHaveLength(2);
      expect(screen.getAllByRole("link", { name: "CY000001" })).toHaveLength(2);
      const hasDuplicateKeyWarning = consoleError.mock.calls.some(([message]) =>
        String(message).includes("Encountered two children with the same key"),
      );
      consoleError.mockRestore();

      expect(hasDuplicateKeyWarning).toBe(false);
    });

    it("renders corrected Experiment detail fields", () => {
      render(
        <InfoPanel
          selectedIds={["experiment-1"]}
          activeTab="experiment"
          selectedRow={{
            exp_id: "1",
            exp_name: "Experiment 1",
            public_repository: "GEO",
          }}
        />,
      );

      expect(screen.getByText("Public Repository")).toBeInTheDocument();
      expect(screen.getByText("GEO")).toBeInTheDocument();
    });

    it("renders corrected Bioset detail fields", () => {
      render(
        <InfoPanel
          selectedIds={["bioset-1"]}
          activeTab="bioset"
          selectedRow={{
            bioset_id: "bioset-1",
            bioset_name: "Bioset 1",
            bioset_criteria: "adjusted p-value < 0.05",
            additional_metadata: "curated",
          }}
        />,
      );

      expect(screen.getByText("Criteria")).toBeInTheDocument();
      expect(screen.getByText("adjusted p-value < 0.05")).toBeInTheDocument();
      expect(screen.getAllByText("Additional Metadata")).toHaveLength(2);
      expect(screen.getByText("curated")).toBeInTheDocument();
    });

    it("renders ppi details for a selected interaction row", () => {
      render(
        <InfoPanel
          selectedIds={["ppi-1"]}
          activeTab="ppi"
          isLoading={false}
          selectedRow={{
            id: "ppi-1",
            interactor_a: "fig|224914.16.peg.635",
            genome_name_a: "Brucella melitensis bv. 1 str. 16M [WGS]",
            interactor_b: "fig|224914.16.peg.2425",
            category: "PPI",
            evidence: ["experimental"],
          }}
        />,
      );

      expect(
        screen.getAllByText("fig|224914.16.peg.635").length,
      ).toBeGreaterThan(0);
      expect(screen.getByText("Genome Name A")).toBeInTheDocument();
      // "Interactor B" appears in both the section header and the field row, so
      // assert the whole row to catch an empty value cell.
      const interactorBFieldRows = screen
        .getAllByText("Interactor B")
        .flatMap(
          (label) =>
            label.closest('[data-slot="detail-row"]')?.textContent ?? [],
        );
      expect(interactorBFieldRows).toEqual([
        "Interactor Bfig|224914.16.peg.2425",
      ]);
      expect(screen.getByText("PPI")).toBeInTheDocument();
    });
  });
});

describe("InfoPanel — empty sections", () => {
  const partialFeature = {
    patric_id: "fig|1.1.peg.2",
    genome_id: "1.1",
    product: "Focus protein",
  };

  it("shows a section with no values as None available", () => {
    render(
      <InfoPanel
        selectedIds={["fig|1.1.peg.2"]}
        activeTab="genome_feature"
        selectedRow={partialFeature}
      />,
    );
    expect(screen.getByRole("button", { name: "Location" })).toBeInTheDocument();
    expect(screen.getAllByText("None available").length).toBeGreaterThan(0);
  });

  it("leaves such sections out with hideEmptySections", () => {
    render(
      <InfoPanel
        selectedIds={["fig|1.1.peg.2"]}
        activeTab="genome_feature"
        selectedRow={partialFeature}
        hideEmptySections
      />,
    );
    for (const kept of ["Genome", "Identifiers", "Annotation"]) {
      expect(screen.getByRole("button", { name: kept })).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: "Location" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("None available")).not.toBeInTheDocument();
  });
});

describe("InfoPanel — Feature product", () => {
  it("omits the Data API's 'undefined <feature_type>' product placeholder", () => {
    render(
      <InfoPanel
        selectedIds={["fig|1.1.gap.2"]}
        activeTab="genome_feature"
        selectedRow={{
          patric_id: "fig|1.1.gap.2",
          feature_type: "gap",
          product: "undefined gap",
          gene: "x",
        }}
      />,
    );
    expect(screen.getByText("Feature Type")).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
    expect(screen.queryByText("Product")).not.toBeInTheDocument();
  });

  it("keeps a real product", () => {
    render(
      <InfoPanel
        selectedIds={["fig|1.1.peg.2"]}
        activeTab="genome_feature"
        selectedRow={{
          patric_id: "fig|1.1.peg.2",
          feature_type: "CDS",
          product: "Aspartokinase",
        }}
      />,
    );
    expect(screen.getByText("Product")).toBeInTheDocument();
    expect(screen.getByText("Aspartokinase")).toBeInTheDocument();
  });
});

describe("InfoPanel — Domains and Motifs InterPro ID", () => {
  it("omits the InterPro ID row, and its link, when the Data API wrote a lone dash", () => {
    render(
      <InfoPanel
        selectedIds={["pf1"]}
        activeTab="protein_feature"
        selectedRow={{
          id: "pf1",
          genome_id: "83332.12",
          interpro_id: "-",
          interpro_description: "-",
        }}
      />,
    );
    expect(screen.getByText("Interpro Description")).toBeInTheDocument();
    expect(screen.queryByText("Interpro ID")).not.toBeInTheDocument();
    expect(document.querySelector('a[href*="ebi.ac.uk"]')).toBeNull();
  });

  it("links a real InterPro ID to its InterPro entry", () => {
    render(
      <InfoPanel
        selectedIds={["pf2"]}
        activeTab="protein_feature"
        selectedRow={{
          id: "pf2",
          genome_id: "83332.12",
          interpro_id: "IPR001364",
        }}
      />,
    );
    expect(screen.getByText("Interpro ID")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "IPR001364" })).toHaveAttribute(
      "href",
      "https://www.ebi.ac.uk/interpro/entry/InterPro/IPR001364/",
    );
  });
});

describe("InfoPanel — header", () => {
  it("titles the record, unless its host already names it", () => {
    const row = { patric_id: "fig|1.1.peg.2", genome_id: "1.1" };
    const { rerender } = render(
      <InfoPanel
        selectedIds={["fig|1.1.peg.2"]}
        activeTab="genome_feature"
        selectedRow={row}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "fig|1.1.peg.2" }),
    ).toBeInTheDocument();
    rerender(
      <InfoPanel
        selectedIds={["fig|1.1.peg.2"]}
        activeTab="genome_feature"
        selectedRow={row}
        hideHeader
      />,
    );
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.getByText("fig|1.1.peg.2")).toBeInTheDocument();
  });

  it("titles an AMR phenotype by its antibiotic", () => {
    render(
      <InfoPanel
        selectedIds={["amr-row-7"]}
        activeTab="genome_amr"
        selectedRow={{
          id: "amr-row-7",
          genome_id: "83332.12",
          antibiotic: "ciprofloxacin",
          resistant_phenotype: "Resistant",
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "ciprofloxacin" }),
    ).toBeInTheDocument();
  });

  it.each([
    [
      "a feature with no PATRIC ID",
      "genome_feature",
      "PATRIC.83332.12.NC_000962.CDS.34.1524.fwd",
      { feature_id: "PATRIC.83332.12.NC_000962.CDS.34.1524.fwd", genome_id: "83332.12" },
    ],
    ["an AMR phenotype with no antibiotic", "genome_amr", "amr-row-8", { id: "amr-row-8" }],
  ])(
    "names the heading by the row's id when %s has no title value",
    (_case, activeTab, id, row) => {
      render(
        <InfoPanel selectedIds={[id]} activeTab={activeTab} selectedRow={row} />,
      );
      const heading = screen.getByRole("heading", { level: 2 });
      expect(heading).toHaveAccessibleName(id);
      expect(heading).toHaveTextContent(id);
    },
  );
});

describe("InfoPanel — metadata link classification", () => {
  it("keeps Genome ID an internal relative link, not rebased onto a production origin", () => {
    render(
      <InfoPanel
        selectedIds={["genome-1"]}
        activeTab="genome"
        selectedRow={{
          genome_id: "83332.12",
          genome_name: "M. tuberculosis H37Rv",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "83332.12" });
    expect(link).toHaveAttribute("href", "/genome/83332.12");
    expect(link).not.toHaveAttribute("target");
  });

  it("renders Genome's NCBI Taxon ID as a safe external new-tab link", () => {
    render(
      <InfoPanel
        selectedIds={["genome-1"]}
        activeTab="genome"
        selectedRow={{
          genome_id: "83332.12",
          genome_name: "M. tuberculosis H37Rv",
          taxon_id: "83332",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "83332" });
    expect(link).toHaveAttribute(
      "href",
      "https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=83332",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("fixes Genome Feature's Taxon ID to the canonical internal taxonomy route", () => {
    render(
      <InfoPanel
        selectedIds={["feature-1"]}
        activeTab="genome_feature"
        selectedRow={{
          genome_id: "83332.12",
          taxon_id: "83332",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "83332" });
    expect(link).toHaveAttribute("href", "/taxonomy/83332");
    expect(link).not.toHaveAttribute("target");
  });

  it("resolves Genome Feature's row-aware Genome Name link from genome_id", () => {
    render(
      <InfoPanel
        selectedIds={["feature-1"]}
        activeTab="genome_feature"
        selectedRow={{
          genome_id: "83332.12",
          genome_name: "M. tuberculosis H37Rv",
        }}
      />,
    );

    const link = screen.getByRole("link", {
      name: "M. tuberculosis H37Rv",
    });
    expect(link).toHaveAttribute("href", "/genome/83332.12");
  });

  it("fixes Strain's Taxon ID to the canonical internal taxonomy route", () => {
    render(
      <InfoPanel
        selectedIds={["strain-1"]}
        activeTab="strain"
        selectedRow={{
          id: "strain-1",
          strain: "A/test/1/2024",
          taxon_id: "1580",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "1580" });
    expect(link).toHaveAttribute("href", "/taxonomy/1580");
    expect(link).not.toHaveAttribute("target");
  });

  it("upgrades Protein Feature's RefSeq Locus Tag link to https", () => {
    render(
      <InfoPanel
        selectedIds={["protein-feature-1"]}
        activeTab="protein_feature"
        selectedRow={{
          genome_id: "83332.12",
          refseq_locus_tag: "RVBD_0001",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "RVBD_0001" });
    expect(link).toHaveAttribute(
      "href",
      "https://www.ncbi.nlm.nih.gov/protein/?term=RVBD_0001",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("skips an array link entry whose value resolves to nothing, without breaking the rest", () => {
    render(
      <InfoPanel
        selectedIds={["strain-1"]}
        activeTab="strain"
        selectedRow={{
          id: "strain-1",
          strain: "A/test/1/2024",
          genome_ids: ["100.1", ""],
        }}
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("100.1");
    expect(links[0]).toHaveAttribute("href", "/genome/100.1");
  });

  it("suppresses the whole row when every array link entry resolves to nothing", () => {
    render(
      <InfoPanel
        selectedIds={["strain-1"]}
        activeTab="strain"
        selectedRow={{
          id: "strain-1",
          strain: "A/test/1/2024",
          genome_ids: ["", ""],
        }}
      />,
    );

    expect(screen.queryByText("Genome IDs")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("rewrites Genome Sequence's stale FeatureList target onto the internal Feature collection RQL", () => {
    render(
      <InfoPanel
        selectedIds={["sequence-1"]}
        activeTab="genome_sequence"
        selectedRow={{
          genome_id: "83332.12",
          sequence_id: "83332.12.1",
        }}
      />,
    );

    const link = screen.getByRole("link", { name: "83332.12.1" });
    expect(link).toHaveAttribute(
      "href",
      "/feature?rql=and(eq(annotation,PATRIC),eq(sequence_id,83332.12.1),eq(feature_type,CDS))",
    );
    expect(link).not.toHaveAttribute("target");
  });
});

describe("InfoPanel — code-like values", () => {
  it("sets IDs in monospace with a copy button, and leaves other values alone", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(
      <InfoPanel
        selectedIds={["epitope-1"]}
        activeTab="epitope"
        selectedRow={{
          epitope_id: "1",
          epitope_type: "Linear peptide",
          epitope_sequence: "MKTAYIAK",
          organism: "Influenza A virus",
        }}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Copy Epitope Sequence" }),
    );
    expect(writeText).toHaveBeenCalledWith("MKTAYIAK");
    expect(screen.getByText("MKTAYIAK").closest("dd")).toHaveClass("font-mono");
    expect(screen.getByText("Influenza A virus").closest("dd")).not.toHaveClass(
      "font-mono",
    );
    expect(
      screen.queryByRole("button", { name: /^Copy Organism/ }),
    ).not.toBeInTheDocument();
  });

  it("treats an interaction's per-side IDs (`_a`/`_b`) as code-like", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(
      <InfoPanel
        selectedIds={["ppi-1"]}
        activeTab="ppi"
        selectedRow={{
          id: "ppi-1",
          interactor_a: "fig|224914.16.peg.635",
          interactor_b: "fig|224914.16.peg.2425",
          interactor_desc_a: "Chaperone protein DnaK",
          genome_id_a: "224914.16",
          refseq_locus_tag_a: "BME_RS03165",
          feature_id_b: "PATRIC.224914.16.NC_003318.CDS.1.2",
          gene_a: "dnaK",
        }}
      />,
    );
    for (const label of [
      "Interactor A",
      "Interactor B",
      "Genome ID A",
      "RefSeq Locus Tag A",
      "Feature ID B",
    ]) {
      expect(
        screen.getByRole("button", { name: `Copy ${label}` }),
      ).toBeInTheDocument();
    }
    // The interactors are `fig|…` ids, so they read and copy as code (A is also the band's title).
    for (const [label, id] of [
      ["Interactor A", "fig|224914.16.peg.635"],
      ["Interactor B", "fig|224914.16.peg.2425"],
    ]) {
      const fieldRow = screen
        .getByRole("button", { name: `Copy ${label}` })
        .closest<HTMLElement>('[data-slot="detail-row"]');
      expect(fieldRow).not.toBeNull();
      expect(
        within(fieldRow ?? document.body).getByText(id).closest("dd"),
      ).toHaveClass("font-mono");
    }
    expect(screen.getByText("Chaperone protein DnaK").closest("dd")).not.toHaveClass(
      "font-mono",
    );
    expect(screen.getByText("BME_RS03165").closest("dd")).toHaveClass(
      "font-mono",
    );
    expect(screen.getByText("dnaK").closest("dd")).not.toHaveClass("font-mono");
    await userEvent.click(
      screen.getByRole("button", { name: "Copy Genome ID A" }),
    );
    expect(writeText).toHaveBeenCalledWith("224914.16");
  });
});

describe("InfoPanel — genome Type Info", () => {
  it("shows a genome's H1 Clade Global", () => {
    render(
      <InfoPanel
        selectedIds={["11320.1"]}
        activeTab="genome"
        selectedRow={{ genome_id: "11320.1", h1_clade_global: "1A.3.3.2" }}
      />,
    );
    expect(screen.getByText("H1 Clade Global")).toBeInTheDocument();
    expect(screen.getByText("1A.3.3.2")).toBeInTheDocument();
  });
});
