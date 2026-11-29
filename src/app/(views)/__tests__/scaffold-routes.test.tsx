import { render, screen } from "@testing-library/react";

import type { SearchParamsRecord } from "@/lib/views/rql";
import DomainsAndMotifsPage from "../domains-and-motifs/page";
import ExperimentCollectionPage from "../experiment/page";
import GenomeCollectionPage from "../genome/page";
import StrainListPage from "../strain/page";
import TaxonomyCollectionPage from "../taxonomy/page";

vi.mock("../strain/strain-collection", () => ({
  StrainCollection: ({ initialState }: { initialState: unknown }) => (
    <div data-testid="strain-collection">{JSON.stringify(initialState)}</div>
  ),
}));

vi.mock("../domains-and-motifs/domains-and-motifs-collection", () => ({
  DomainsAndMotifsCollection: ({ initialState }: { initialState: unknown }) => (
    <div data-testid="domains-collection">{JSON.stringify(initialState)}</div>
  ),
}));

vi.mock("../experiment/experiment-collection", () => ({
  ExperimentCollection: ({
    initialState,
    activeTab,
  }: {
    initialState: unknown;
    activeTab: string;
  }) => (
    <div data-testid="experiment-collection" data-tab={activeTab}>
      {JSON.stringify(initialState)}
    </div>
  ),
}));

vi.mock("../genome/genome-collection", () => ({
  GenomeCollection: ({ initialState }: { initialState: unknown }) => (
    <div data-testid="genome-collection">{JSON.stringify(initialState)}</div>
  ),
}));

vi.mock("../genome/genome-list-overview", () => ({
  GenomeListOverview: () => null,
}));

vi.mock("../taxonomy/taxonomy-collection", () => ({
  TaxonomyCollection: ({ initialState }: { initialState: unknown }) => (
    <div data-testid="taxonomy-collection">{JSON.stringify(initialState)}</div>
  ),
}));

type ListPage = (props: {
  searchParams: Promise<SearchParamsRecord>;
}) => Promise<React.ReactNode>;

it.each<{
  name: string;
  Page: ListPage;
  testId: string;
  searchParams: SearchParamsRecord;
  expected: string[];
  tab?: string;
}>([
  {
    name: "strain list",
    Page: StrainListPage,
    testId: "strain-collection",
    searchParams: { keyword: "H1N1", strain: "A/B strain", page: "2" },
    expected: ['"keyword":"H1N1"', '"strain":["A/B strain"]', '"page":2'],
  },
  {
    name: "domains and motifs",
    Page: DomainsAndMotifsPage,
    testId: "domains-collection",
    searchParams: {
      keyword: "kinase",
      genome_id: "83332.12",
      source: ["InterPro", "CDD"],
      page: "2",
    },
    expected: [
      '"keyword":"kinase"',
      '"genome_id":["83332.12"]',
      '"source":["InterPro","CDD"]',
      '"page":2',
    ],
  },
  {
    name: "experiment list",
    Page: ExperimentCollectionPage,
    testId: "experiment-collection",
    searchParams: {
      keyword: "RNA",
      taxon_id: "561",
      page: "2",
      sort: "exp_id:desc",
      tab: "biosets",
    },
    expected: ['"keyword":"RNA"', '"taxon_id":["561"]', '"page":2'],
    tab: "biosets",
  },
  {
    name: "genome list",
    Page: GenomeCollectionPage,
    testId: "genome-collection",
    searchParams: {
      keyword: "coli",
      taxon_id: "561",
      page: "2",
      sort: "genome_length:desc",
    },
    expected: ['"keyword":"coli"', '"taxon_id":["561"]', '"page":2'],
  },
  {
    name: "taxonomy list",
    Page: TaxonomyCollectionPage,
    testId: "taxonomy-collection",
    searchParams: {
      keyword: "influenza",
      taxon_rank: ["species", "genus"],
      page: "2",
      sort: "taxon_name:asc",
    },
    expected: [
      '"keyword":"influenza"',
      '"taxon_rank":["species","genus"]',
      '"page":2',
    ],
  },
])(
  "$name parses canonical URL state in the server component",
  async ({ Page, testId, searchParams, expected, tab }) => {
    render(await Page({ searchParams: Promise.resolve(searchParams) }));
    const collection = screen.getByTestId(testId);
    for (const text of expected) {
      expect(collection).toHaveTextContent(text);
    }
    if (tab !== undefined) {
      expect(collection).toHaveAttribute("data-tab", tab);
    }
  },
);

it("domains and motifs preserves a legacy RQL filter", async () => {
  render(
    await DomainsAndMotifsPage({
      searchParams: Promise.resolve({
        filter: "eq(source,InterPro)",
      }),
    }),
  );
  expect(screen.getByTestId("domains-collection")).toHaveTextContent(
    '"rql":"eq(source,InterPro)"',
  );
});
