import { render, screen, within } from "@testing-library/react";
import { guideUrls } from "@/lib/guides/guide-urls";
import { DataApiError } from "@/lib/data-api/repository";

const mocks = vi.hoisted(() => ({
  getEpitope: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  usePathname: () => "/epitope/15780",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/epitope-view/server", () => ({ getEpitope: mocks.getEpitope }));

interface ResourceChildCollectionProps {
  resource: string;
  rql: string;
}

vi.mock("@/components/views", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/views")>();
  const { useDownloadNameScope } = await import(
    "@/components/views/download-name-scope"
  );
  return {
    ...original,
    ResourceChildCollection: ({
      resource,
      rql,
    }: ResourceChildCollectionProps) => (
      <div
        data-testid="resource-child"
        data-resource={resource}
        data-rql={rql}
        data-download-subject={useDownloadNameScope().subject}
      />
    ),
  };
});

import EpitopePage, { generateMetadata } from "../page";

const epitope = {
  epitope_id: "15780",
  epitope_type: "Discontinuous peptide",
  epitope_sequence: "A1, C4, D8",
  organism: "Influenza A virus",
  taxon_id: 11520,
  protein_name: "Hemagglutinin",
  total_assays: 2,
  assay_results: ["Positive", "Negative"],
  comments: "Residues are not assumed to be contiguous.",
};

describe("Epitope member route", () => {
  beforeEach(() => {
    mocks.getEpitope.mockReset();
    mocks.notFound.mockClear();
    mocks.redirect.mockClear();
    mocks.getEpitope.mockResolvedValue(epitope);
  });

  it("renders grouped overview, discontinuous sequence, and IEDB link", async () => {
    render(
      await EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({}),
      }),
    );
    // The h1 stays the IEDB ID; the sequence leads the detail line.
    const heading = screen.getByRole("heading", { level: 1, name: "15780" });
    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" }))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Epitopes", "/epitope"],
      ["Influenza A virus", "/taxonomy/11520"],
    ]);
    expect(heading.closest("header")).toHaveTextContent(
      "A1, C4, D8|Hemagglutinin",
    );
    expect(screen.getAllByText("A1, C4, D8").length).toBeGreaterThan(0);
    expect(screen.getByText("Identity and sequence")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View in IEDB/ })).toHaveAttribute(
      "href",
      "https://www.iedb.org/epitope/15780",
    );
    await expect(
      generateMetadata({ params: Promise.resolve({ epitopeId: "15780" }) }),
    ).resolves.toMatchObject({ title: "A1, C4, D8 | Epitope" });
  });

  it("falls back to the type and a taxonomy label when the protein and organism are empty", async () => {
    // The schema accepts `""`, which `??` would keep.
    mocks.getEpitope.mockResolvedValue({
      ...epitope,
      epitope_type: "Linear peptide",
      protein_name: "",
      organism: "",
    });
    render(
      await EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({}),
      }),
    );
    const heading = screen.getByRole("heading", { level: 1, name: "15780" });
    expect(heading.closest("header")).toHaveTextContent(
      "A1, C4, D8|Linear peptide",
    );
    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" }))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["Epitopes", "/epitope"],
      ["Taxonomy 11520", "/taxonomy/11520"],
    ]);
    await expect(
      generateMetadata({ params: Promise.resolve({ epitopeId: "15780" }) }),
    ).resolves.toMatchObject({ description: "Epitope record 15780" });
  });

  it("renders the exact assays collection", async () => {
    render(
      await EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({ tab: "assays" }),
      }),
    );
    expect(screen.getByTestId("resource-child")).toHaveAttribute(
      "data-resource",
      "epitope_assay",
    );
    expect(screen.getByTestId("resource-child")).toHaveAttribute(
      "data-rql",
      "eq(epitope_id,15780)",
    );
    expect(screen.getByTestId("resource-child")).toHaveAttribute(
      "data-download-subject",
      "epitope-15780",
    );
  });

  it("resolves one identifier from both entry points for a percent-bearing ID", async () => {
    // The page receives `encodeURIComponent(id)` and `generateMetadata` the
    // decoded `id`; each gets its real encoding.
    const percentId = "15780%2F1";
    mocks.getEpitope.mockResolvedValue(epitope);

    await EpitopePage({
      params: Promise.resolve({ epitopeId: encodeURIComponent(percentId) }),
      searchParams: Promise.resolve({}),
    });
    await generateMetadata({
      params: Promise.resolve({ epitopeId: percentId }),
    });

    const requestedIds = mocks.getEpitope.mock.calls.map(
      (call: unknown[]) => call[0],
    );
    expect(requestedIds).toEqual([percentId, percentId]);
  });

  it("canonicalizes invalid tabs while preserving unrelated parameters", async () => {
    await expect(
      EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({ tab: "missing", source: "search" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/epitope/15780?source=search");
  });

  it("uses notFound for absent and inaccessible records", async () => {
    mocks.getEpitope.mockResolvedValue(null);
    await expect(
      EpitopePage({
        params: Promise.resolve({ epitopeId: "missing" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    mocks.getEpitope.mockRejectedValue(
      new DataApiError("Forbidden", 403, "forbidden"),
    );
    await expect(
      EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("preserves upstream failures", async () => {
    mocks.getEpitope.mockRejectedValue(
      new Error("Epitope backend unavailable"),
    );
    await expect(
      EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("Epitope backend unavailable");
  });

  it.each([
    ["Overview", {}],
    ["Assays", { tab: "assays" }],
  ])("opens the Epitopes guide from the header on the %s tab", async (_tab, query) => {
    render(
      await EpitopePage({
        params: Promise.resolve({ epitopeId: "15780" }),
        searchParams: Promise.resolve(query),
      }),
    );
    expect(
      screen.getByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toHaveAttribute("href", guideUrls.epitopes);
  });
});
