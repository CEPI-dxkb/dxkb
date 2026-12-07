import { render, screen, within } from "@testing-library/react";

import type { OrganismTaxonomy } from "@/lib/services/organisms/types";

import { PageHeader } from "@/components/headers/page-header";

import { taxonHeaderProps } from "../taxon-header";

const ecoliK12: OrganismTaxonomy = {
  taxonId: 83333,
  taxonName: "Escherichia coli K-12",
  taxonRank: "strain",
  genomes: 100,
  lineageIds: [131567, 2, 3379134, 1224, 1236, 91347, 543, 561, 562, 83333],
  lineageNames: [
    "cellular organisms",
    "Bacteria",
    "Pseudomonadati",
    "Pseudomonadota",
    "Gammaproteobacteria",
    "Enterobacterales",
    "Enterobacteriaceae",
    "Escherichia",
    "Escherichia coli",
    "Escherichia coli K-12",
  ],
  lineageRanks: [
    "cellular root",
    "domain",
    "kingdom",
    "phylum",
    "class",
    "order",
    "family",
    "genus",
    "species",
    "strain",
  ],
};

const coronaviridae: OrganismTaxonomy = {
  taxonId: 11118,
  taxonName: "Coronaviridae",
  taxonRank: "family",
  genomes: 1,
  lineageIds: [10239, 2559587, 2732396, 2732408, 2732506, 76804, 2499399, 11118],
  lineageNames: [
    "Viruses",
    "Riboviria",
    "Orthornavirae",
    "Pisuviricota",
    "Pisoniviricetes",
    "Nidovirales",
    "Cornidovirineae",
    "Coronaviridae",
  ],
  lineageRanks: [
    "acellular root",
    "realm",
    "kingdom",
    "phylum",
    "class",
    "order",
    "suborder",
    "family",
  ],
};

/** The trail's links, read from the Breadcrumb nav only. */
function trailLinks() {
  return within(screen.getByRole("navigation", { name: "Breadcrumb" }))
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);
}

/** The taxon page's header: the shell renders one `PageHeader` from these parts. */
function renderHeader(taxon: OrganismTaxonomy | null, displayName: string) {
  return render(<PageHeader {...taxonHeaderProps(taxon, displayName)} />);
}

function title(name: string) {
  return screen.getByRole("heading", { level: 1, name });
}

describe("taxonHeaderProps", () => {
  it("returns the Taxon View header parts, with the ancestors as the trail", () => {
    const parts = taxonHeaderProps(ecoliK12, "E. coli K-12");
    expect(parts).toEqual(
      expect.objectContaining({
        entityType: "Taxon View",
        title: "Escherichia coli K-12",
      }),
    );
    expect(parts.meta).toBeUndefined();
    expect(parts.crumbs).toBeDefined();
  });

  it("returns no trail and no meta for an unknown taxon", () => {
    expect(taxonHeaderProps(null, "Brucella")).toEqual({
      entityType: "Taxon View",
      title: "Brucella",
    });
  });

  it("falls back to the display name when taxon is null, with no trail", () => {
    renderHeader(null, "Brucella");
    expect(title("Brucella")).toHaveClass("sm:text-3xl");
    expect(screen.getByText("Taxon View")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("labels the header Taxon View in the foreground colour", () => {
    renderHeader(ecoliK12, "E. coli K-12");
    expect(screen.getByText("Taxon View")).toHaveClass("text-foreground");
  });

  it("shows the taxon as the large title, never screen-reader-only", () => {
    renderHeader(coronaviridae, "Coronaviridae");
    const heading = title("Coronaviridae");
    expect(heading).toHaveClass("sm:text-3xl");
    expect(heading).not.toHaveClass("sr-only");
    expect(trailLinks()).toEqual([
      ["Pisuviricota", "/taxonomy/2732408"],
      ["Pisoniviricetes", "/taxonomy/2732506"],
      ["Nidovirales", "/taxonomy/76804"],
    ]);
  });

  it("shows BV-BRC's ranked ancestors and the strain as the heading", () => {
    renderHeader(ecoliK12, "E. coli K-12");

    expect(trailLinks()).toEqual([
      ["Pseudomonadota", "/taxonomy/1224"],
      ["Gammaproteobacteria", "/taxonomy/1236"],
      ["Enterobacterales", "/taxonomy/91347"],
      ["Enterobacteriaceae", "/taxonomy/543"],
      ["Escherichia", "/taxonomy/561"],
      ["Escherichia coli", "/taxonomy/562"],
    ]);
    expect(title("Escherichia coli K-12")).toHaveClass("sm:text-3xl");
  });

  it("makes a whitelisted taxon its own heading without repeating it", () => {
    renderHeader(
      {
        ...ecoliK12,
        taxonId: 562,
        taxonName: "Escherichia coli",
        taxonRank: "species",
        lineageIds: ecoliK12.lineageIds.slice(0, 9),
        lineageNames: ecoliK12.lineageNames.slice(0, 9),
        lineageRanks: ecoliK12.lineageRanks?.slice(0, 9),
      },
      "Escherichia coli",
    );
    expect(trailLinks().at(-1)).toEqual(["Escherichia", "/taxonomy/561"]);
    expect(
      screen.getByRole("heading", { level: 1, name: "Escherichia coli" }),
    ).toBeInTheDocument();
  });

  it("shows an empty trail for a domain, as BV-BRC does, with the taxon as the visible title", () => {
    renderHeader(
      {
        taxonId: 2,
        taxonName: "Bacteria",
        taxonRank: "domain",
        genomes: 1,
        lineageIds: [131567, 2],
        lineageNames: ["cellular organisms", "Bacteria"],
        lineageRanks: ["cellular root", "domain"],
      },
      "Bacteria landing",
    );
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    // A ranked lineage with no shown rank once hid the heading; the title is
    // always visible now.
    const heading = title("Bacteria");
    expect(heading).not.toHaveClass("sr-only");
    expect(heading).toHaveClass("sm:text-3xl");
  });

  it("keeps a visible h1 when the lineage arrays do not line up", () => {
    renderHeader(
      { ...ecoliK12, lineageNames: ecoliK12.lineageNames.slice(1) },
      "E. coli K-12",
    );
    expect(screen.queryAllByRole("link")).toEqual([]);
    const heading = title("Escherichia coli K-12");
    expect(heading).not.toHaveClass("sr-only");
    expect(heading).toHaveClass("sm:text-3xl");
  });

  it("renders a rank BV-BRC repeats without a duplicate-key warning", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    renderHeader(
      {
        taxonId: 4,
        taxonName: "Leaf",
        taxonRank: "no rank",
        genomes: 1,
        lineageIds: [1, 2, 3, 4],
        lineageNames: ["Phylum A", "Class A", "Class B", "Leaf"],
        lineageRanks: ["phylum", "class", "class", "no rank"],
      },
      "Leaf",
    );
    expect(trailLinks()).toEqual([
      ["Phylum A", "/taxonomy/1"],
      ["Class A", "/taxonomy/2"],
      ["Class A", "/taxonomy/2"],
    ]);
    expect(consoleError.mock.calls.flat().join(" ")).not.toContain("same key");
    consoleError.mockRestore();
  });

  it("shows no genome count, which the Overview tab and the Genomes tab carry", () => {
    renderHeader(ecoliK12, "E. coli K-12");
    expect(screen.queryByText(/Genomes/)).not.toBeInTheDocument();
  });
});
