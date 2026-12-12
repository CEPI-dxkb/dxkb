import { render, screen } from "@testing-library/react";

const navigation = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => navigation.searchParams,
}));

import {
  TabContentSearchParams,
  useTabContentSearchParams,
} from "../tab-content-search-params";

function SearchProbe() {
  return <output>{useTabContentSearchParams().toString()}</output>;
}

function tabContent(tab: string | null) {
  return (
    <TabContentSearchParams tab={tab}>
      <SearchProbe />
    </TabContentSearchParams>
  );
}

function setUrl(search: string) {
  navigation.searchParams = new URLSearchParams(search);
}

beforeEach(() => {
  setUrl("");
});

it("reads the URL outside a tab shell", () => {
  setUrl("tab=genomes&collection_year=2025");
  render(<SearchProbe />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2025",
  );
});

it("follows the URL while it names the rendered tab", () => {
  setUrl("tab=genomes&collection_year=2025");
  const { rerender } = render(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2025",
  );

  setUrl("tab=genomes&collection_year=2024");
  rerender(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2024",
  );
  setUrl("tab=genomes&collection_year=2024&biosets.page=2");
  rerender(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2024&biosets.page=2",
  );

  // The URL then names another tab: the content holds the latest search it
  // matched (page 2), not the first one or an earlier step.
  setUrl("tab=taxa");
  rerender(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2024&biosets.page=2",
  );
});

it("keeps the last matching search while the URL names another tab", () => {
  setUrl("tab=genomes&collection_year=2025");
  const { rerender } = render(tabContent("genomes"));

  setUrl("");
  rerender(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent(
    "tab=genomes&collection_year=2025",
  );

  rerender(tabContent(null));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it.each([
  {
    name: "matches a URL without a tab param to null",
    steps: [
      { url: "collection_year=2025", tab: null, shows: "collection_year=2025" },
      { url: "tab=genomes", tab: null, shows: "collection_year=2025" },
    ],
  },
  {
    name: "follows a legacy ?view= URL once its content is rendered for no tab",
    steps: [
      {
        url: "tab=genomes&collection_year=2025",
        tab: "genomes",
        shows: "tab=genomes&collection_year=2025",
      },
      {
        url: "view=genomes",
        tab: "genomes",
        shows: "tab=genomes&collection_year=2025",
      },
      { url: "view=genomes", tab: null, shows: "view=genomes" },
      {
        url: "view=genomes&collection_year=2024",
        tab: null,
        shows: "view=genomes&collection_year=2024",
      },
    ],
  },
])("$name", ({ steps }) => {
  setUrl(steps[0].url);
  const { rerender } = render(tabContent(steps[0].tab));
  expect(screen.getByRole("status")).toHaveTextContent(steps[0].shows);

  for (const step of steps.slice(1)) {
    setUrl(step.url);
    rerender(tabContent(step.tab));
    expect(screen.getByRole("status")).toHaveTextContent(step.shows);
  }
});

it("falls back to the URL when the content never matched it", () => {
  setUrl("tab=bogus");
  const { rerender } = render(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent("tab=bogus");

  setUrl("tab=bogus&page=2");
  rerender(tabContent("genomes"));
  expect(screen.getByRole("status")).toHaveTextContent("tab=bogus&page=2");
});
