import { render, screen, within } from "@testing-library/react";

import type { TaxonMatch } from "@/lib/search/all-types-search";
import { SearchResultsHeader } from "../search-results-header";

const coronaviridae: TaxonMatch = {
  name: "Coronaviridae",
  taxonId: "11118",
  href: "/taxonomy/11118",
  genomes: 9_471_991,
  rank: "Family",
  parents: ["Viruses", "Riboviria"],
};

function renderMatch(match: TaxonMatch) {
  render(
    <SearchResultsHeader
      label="Coronaviridae"
      summary="12 results"
      match={match}
    />,
  );
  return within(screen.getByRole("region", { name: "Best match" }));
}

describe("SearchResultsHeader", () => {
  it("heads the page with the search and announces the summary", () => {
    render(<SearchResultsHeader label="Coronaviridae" summary="12 results" />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Results for Coronaviridae",
    );
    expect(screen.getByText("12 results")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(
      screen.queryByRole("region", { name: "Best match" }),
    ).not.toBeInTheDocument();
  });

  it("holds the best match in the same header, with its rank, genome count and ID", () => {
    const match = renderMatch(coronaviridae);

    expect(
      screen.getByRole("heading", { level: 1 }).closest("header"),
    ).toContainElement(screen.getByRole("region", { name: "Best match" }));
    expect(
      match.getByText("Family · 9,471,991 genomes · Taxon ID 11118"),
    ).toBeInTheDocument();
    expect(match.getByTitle("Viruses › Riboviria")).toBeInTheDocument();
    expect(
      match.getByRole("link", { name: /Open taxon view/ }),
    ).toHaveAttribute("href", "/taxonomy/11118");
  });

  it("shows a count of zero rather than leaving it out", () => {
    const match = renderMatch({ ...coronaviridae, genomes: 0 });

    expect(
      match.getByText("Family · 0 genomes · Taxon ID 11118"),
    ).toBeInTheDocument();
  });

  it("leaves the genome figure out when the count is unavailable", () => {
    const match = renderMatch({ ...coronaviridae, genomes: null });

    expect(match.getByText("Family · Taxon ID 11118")).toBeInTheDocument();
    expect(match.queryByText(/genomes/)).not.toBeInTheDocument();
  });

  it("offers no taxon links for a match without a page", () => {
    const match = renderMatch({ ...coronaviridae, href: null });

    expect(match.getByText("Coronaviridae")).not.toHaveAttribute("href");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Explore taxon/ }),
    ).not.toBeInTheDocument();
  });

  it("holds a hidden placeholder for the match while the search runs", () => {
    const { container } = render(
      <SearchResultsHeader
        label="Coronaviridae"
        summary="Searching every DXKB data type…"
        match={coronaviridae}
        loading
      />,
    );

    expect(
      screen.queryByRole("region", { name: "Best match" }),
    ).not.toBeInTheDocument();
    expect(container.querySelector("header [aria-hidden]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
