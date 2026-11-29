import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../genome-collection", async () => {
  const { useState } = await import("react");
  return {
    GenomeCollection: ({
      initialState,
      overview,
    }: {
      initialState: {
        page: number;
        sort: string;
        filters: Record<string, string[]>;
      };
      overview?: React.ReactNode;
    }) => {
      const [mountedWith] = useState(() => JSON.stringify(initialState));
      return (
        <div>
          <div data-testid="state" data-mounted-with={mountedWith}>
            {JSON.stringify(initialState)}
          </div>
          {overview}
        </div>
      );
    },
  };
});
vi.mock("../genome-list-overview", () => ({
  GenomeListOverview: ({ genomeQuery }: { genomeQuery: unknown }) => (
    <div data-testid="overview">{JSON.stringify(genomeQuery)}</div>
  ),
}));
import GenomeCollectionPage from "../page";

describe("Genome collection route", () => {
  it("renders the overview for the list's query only on the Overview tab", async () => {
    render(
      await GenomeCollectionPage({
        searchParams: Promise.resolve({
          keyword: "pseudomonas",
          tab: "overview",
        }),
      }),
    );
    expect(screen.getByTestId("overview")).toHaveTextContent(
      JSON.stringify({
        fieldRql: "ne(genome_status,Deprecated)",
        keywordRql: "keyword(pseudomonas)",
      }),
    );
  });

  it.each([
    [{ keyword: "pseudomonas" }],
    [{ keyword: "pseudomonas", tab: "genomes" }],
    [{ public: "false", tab: "overview" }],
  ])("renders no overview for %o", async (params) => {
    render(
      await GenomeCollectionPage({ searchParams: Promise.resolve(params) }),
    );
    expect(screen.queryByTestId("overview")).not.toBeInTheDocument();
  });

  it("keeps the collection mounted across queries, so its open menus survive a pick", async () => {
    const { rerender } = render(
      await GenomeCollectionPage({
        searchParams: Promise.resolve({ taxon_id: "561" }),
      }),
    );
    const collection = screen.getByTestId("state");

    rerender(
      await GenomeCollectionPage({
        searchParams: Promise.resolve({ taxon_id: "562", page: "2" }),
      }),
    );

    expect(screen.getByTestId("state")).toBe(collection);
    expect(collection).toHaveTextContent('"taxon_id":["562"]');
    expect(collection).toHaveTextContent('"page":2');
    expect(collection.dataset.mountedWith).toContain('"taxon_id":["561"]');
  });
});
