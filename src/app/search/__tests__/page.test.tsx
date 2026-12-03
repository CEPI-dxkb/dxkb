import { render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/app/all-term-search-results", () => ({
  SearchResults: ({
    query,
    displayQuery,
  }: {
    query: string;
    displayQuery?: string;
  }) => (
    <div
      data-testid="all-results"
      data-query={query}
      data-display-query={displayQuery}
    />
  ),
}));

import GlobalSearch, { generateMetadata } from "../page";

describe("legacy search route", () => {
  beforeEach(() => {
    mocks.redirect.mockClear();
  });

  it("redirects Experiment searches to the canonical collection route", async () => {
    await expect(
      GlobalSearch({
        searchParams: Promise.resolve({
          type: "experiment",
          q: "RNA sequencing",
        }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/experiment?keyword=RNA+sequencing");
  });

  it("normalizes the keyword while preserving other query values", async () => {
    await expect(
      GlobalSearch({
        searchParams: Promise.resolve({
          type: "experiment",
          q: " host/path + treatment ",
          source: "legacy search",
          filter: ["human", "mouse"],
        }),
      }),
    ).rejects.toThrow(
      "NEXT_REDIRECT:/experiment?keyword=host+path+++treatment&source=legacy+search&filter=human&filter=mouse",
    );
  });

  it("redirects legacy Taxa searches and preserves supported collection state", async () => {
    await expect(
      GlobalSearch({
        searchParams: Promise.resolve({
          type: "taxonomy",
          q: "Influenza A",
          taxon_id: ["10239", "11308"],
          sort: "taxon_name:asc",
          ignored: "value",
        }),
      }),
    ).rejects.toThrow(
      "NEXT_REDIRECT:/taxonomy?keyword=Influenza+A&taxon_id=10239&taxon_id=11308&sort=taxon_name:asc",
    );
  });

  it("preserves every canonical Taxa filter through the redirect", async () => {
    await expect(
      GlobalSearch({
        searchParams: Promise.resolve({
          type: "taxonomy",
          q: "influenza",
          taxon_rank: ["species", "genus"],
          genetic_code: "1",
          division: "Viruses",
          refine: "H5N1",
          page: "2",
          ignored: "value",
        }),
      }),
    ).rejects.toThrow(
      "NEXT_REDIRECT:/taxonomy?keyword=influenza&taxon_rank=species&taxon_rank=genus&genetic_code=1&division=Viruses&refine=H5N1&page=2",
    );
  });

  it.each(["genome_sequence", "genome_amr"])(
    "offers the all-types results for the removed %s search",
    async (type) => {
      render(
        await GlobalSearch({
          searchParams: Promise.resolve({ type, q: "Escherichia" }),
        }),
      );
      expect(screen.getByText(/no search view for/i)).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /search all data types/i }),
      ).toHaveAttribute("href", "/search?type=everything&q=Escherichia");
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("prompts for a search term when Overview has no query", async () => {
    render(await GlobalSearch({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/enter a search term/i)).toBeInTheDocument();
  });

  it.each([
    ["unsupported", { type: "pathway", q: "---" }],
    ["everything", { type: "everything", q: " / + " }],
    ["canonical", { type: "genome", q: "---" }],
    ["operator-only", { type: "everything", q: "OR" }],
    ["empty-quote", { type: "everything", q: '""' }],
  ])("prompts for normalized-empty %s searches", async (_label, params) => {
    render(await GlobalSearch({ searchParams: Promise.resolve(params) }));

    expect(screen.getByText(/enter a search term/i)).toBeInTheDocument();
    expect(screen.queryByTestId("all-results")).not.toBeInTheDocument();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("offers the all-types results for a type with no view", async () => {
    render(
      await GlobalSearch({
        searchParams: Promise.resolve({ type: "pathway", q: "Escherichia" }),
      }),
    );
    expect(screen.getByText(/no search view for/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /search all data types/i }),
    ).toHaveAttribute("href", "/search?type=everything&q=Escherichia");
  });

  it("resolves Overview with a query to the all-types results", async () => {
    render(
      await GlobalSearch({
        searchParams: Promise.resolve({ q: "Escherichia" }),
      }),
    );
    expect(screen.getByTestId("all-results")).toHaveAttribute(
      "data-query",
      "Escherichia",
    );
  });

  it.each([
    ["SARS-CoV-2", 'SARS CoV "2"'],
    ["HIV-1", 'HIV "1"'],
  ])(
    "searches the normalized %s but labels it with the typed text",
    async (typed, normalized) => {
      render(
        await GlobalSearch({
          searchParams: Promise.resolve({ type: "everything", q: typed }),
        }),
      );
      const results = screen.getByTestId("all-results");
      expect(results).toHaveAttribute("data-query", normalized);
      expect(results).toHaveAttribute("data-display-query", typed);
    },
  );

  it("labels the results with the trimmed first q, collapsing nothing else", async () => {
    render(
      await GlobalSearch({
        searchParams: Promise.resolve({
          type: "everything",
          q: ["  Influenza  A-1 ", "ignored"],
        }),
      }),
    );
    const results = screen.getByTestId("all-results");
    expect(results).toHaveAttribute("data-query", 'Influenza  A "1"');
    expect(results).toHaveAttribute("data-display-query", "Influenza  A-1");
  });

  it("shows the typed text in the all-types link for a type with no view", async () => {
    render(
      await GlobalSearch({
        searchParams: Promise.resolve({ type: "pathway", q: "SARS-CoV-2" }),
      }),
    );
    const link = screen.getByRole("link", { name: /search all data types/i });
    expect(link).toHaveTextContent(
      "Search all data types for \u201cSARS-CoV-2\u201d",
    );
    expect(link).not.toHaveTextContent('SARS CoV "2"');
    expect(link).toHaveAttribute("href", "/search?type=everything&q=SARS-CoV-2");
  });
});

describe("search page title (DXKBCORE-408)", () => {
  const titleFor = (q?: string) =>
    generateMetadata({ searchParams: Promise.resolve(q === undefined ? {} : { q }) });

  it("names the keyword the user typed", async () => {
    await expect(titleFor("coronavirus")).resolves.toEqual({
      title: "coronavirus | Search",
    });
  });

  it("is just Search with no keyword", async () => {
    await expect(titleFor()).resolves.toEqual({ title: "Search" });
    await expect(titleFor("   ")).resolves.toEqual({ title: "Search" });
  });

  it("cuts a very long keyword so the tab stays readable", async () => {
    const { title } = await titleFor("a".repeat(100));
    expect(title).toBe(`${"a".repeat(59)}… | Search`);
  });
});
