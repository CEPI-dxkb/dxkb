import { render, screen } from "@testing-library/react";

import { FeaturedOrganismsGrid } from "../featured-organisms-grid";

const subtitle = "Curated viruses of biodefense relevance.";

const data = [
  { name: "SARS-CoV-2", href: "/taxonomy/2697049" },
  { name: "Influenza A virus", href: "/taxonomy/2955291" },
  {
    name: "Bacteriophages",
    href: "/genome?rql=eq(genome_name,phage)",
    viewLabel: "genomes",
  },
];

describe("FeaturedOrganismsGrid", () => {
  it("heads the section with its title and subtitle", () => {
    render(
      <FeaturedOrganismsGrid
        data={data}
        title="Featured Viruses"
        subtitle={subtitle}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Featured Viruses" }),
    ).toBeInTheDocument();
    expect(screen.getByText(subtitle)).toBeInTheDocument();
  });

  it("renders one accessible link per item in data, pointing at its href", () => {
    render(
      <FeaturedOrganismsGrid
        data={data}
        title="Featured Viruses"
        subtitle={subtitle}
      />,
    );

    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: "View SARS-CoV-2 overview" }),
    ).toHaveAttribute("href", "/taxonomy/2697049");
    expect(
      screen.getByRole("link", { name: "View Influenza A virus overview" }),
    ).toHaveAttribute("href", "/taxonomy/2955291");
  });

  it("labels an item with a viewLabel by it instead of overview", () => {
    render(
      <FeaturedOrganismsGrid
        data={data}
        title="Featured Viruses"
        subtitle={subtitle}
      />,
    );

    expect(
      screen.getByRole("link", { name: "View Bacteriophages genomes" }),
    ).toHaveAttribute("href", "/genome?rql=eq(genome_name,phage)");
    expect(
      screen.queryByRole("link", { name: "View Bacteriophages overview" }),
    ).not.toBeInTheDocument();
  });
});
