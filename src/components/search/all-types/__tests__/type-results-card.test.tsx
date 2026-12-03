import { render, screen, within } from "@testing-library/react";

import { TypeResultsCard } from "../type-results-card";
import type { ResultRow, TypeResults } from "@/lib/search/all-types-search";

function row(overrides: Partial<ResultRow>): ResultRow {
  return {
    key: "r1",
    title: "Influenza A virus",
    monoTitle: false,
    subtitle: "",
    context: "Human · USA · 2009",
    facts: [],
    id: "11320.1",
    href: "/genome/11320.1",
    ...overrides,
  };
}

function genomes(rows: ResultRow[]): TypeResults {
  return {
    id: "genome",
    label: "Genomes",
    count: rows.length,
    listHref: "/genome?keyword=influenza",
    contextLabel: "Origin",
    rows,
  };
}

describe("TypeResultsCard", () => {
  it("gives every fact a column and reads a fact a row lacks as None", () => {
    render(
      <TypeResultsCard
        type={genomes([
          row({
            key: "a",
            facts: [{ label: "Status", value: "Complete", tone: "success" }],
          }),
          row({
            key: "b",
            facts: [{ label: "GC content", value: "42.8%", numeric: true }],
          }),
        ])}
      />,
    );
    const headers = screen
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers).toEqual(["Name", "Origin", "Status", "GC content", "ID"]);
    const [, first, second] = screen.getAllByRole("row");
    expect(within(first).getAllByText("None")).toHaveLength(1);
    expect(within(second).getAllByText("None")).toHaveLength(1);
  });

  it("puts the subtitle under the name", () => {
    render(
      <TypeResultsCard
        type={genomes([row({ subtitle: "FLUAV, Human Influenza A Virus" })])}
      />,
    );
    const name = screen.getByRole("link", { name: "Influenza A virus" });
    expect(name.closest("td")).toHaveTextContent(
      "FLUAV, Human Influenza A Virus",
    );
  });

  it("marks a status value with a dot that screen readers skip", () => {
    render(
      <TypeResultsCard
        type={genomes([
          row({ facts: [{ label: "Status", value: "Partial", tone: "warning" }] }),
        ])}
      />,
    );
    const value = screen.getAllByText("Partial").at(-1);
    const dot = value?.parentElement?.querySelector('[aria-hidden="true"]');
    expect(dot).toBeInTheDocument();
    expect(dot).toBeEmptyDOMElement();
  });

  it("opens an outside record in a new tab and says so", () => {
    render(
      <TypeResultsCard
        type={genomes([
          row({
            facts: [
              {
                label: "GenBank",
                value: "CY000001",
                href: "https://www.ncbi.nlm.nih.gov/nuccore/CY000001",
              },
            ],
          }),
        ])}
      />,
    );
    const link = screen.getByRole("link", {
      name: "CY000001 (opens in a new tab)",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://www.ncbi.nlm.nih.gov/nuccore/CY000001",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    // Only the record's own title is an arrow-key result.
    expect(link).not.toHaveAttribute("data-result-link");
  });
});
