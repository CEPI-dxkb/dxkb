import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

vi.mock("@/components/footers/footer", () => ({
  default: () => <footer>Site footer</footer>,
}));
vi.mock("@/lib/history-scroll-restoration", () => ({
  restoreHistoryScroll: vi.fn(() => vi.fn()),
}));

import { SearchResults } from "../all-term-search-results";
import { allTypesSearchQueries } from "@/lib/search/all-types-query";
import { AuthBoundary } from "@/lib/auth/provider";
import { restoreHistoryScroll } from "@/lib/history-scroll-restoration";
import { allTypesSearchPath } from "@/lib/search/all-types-search";
import { server } from "@/test-helpers/msw-server";
import {
  createQueryClientWrapper,
  createUiPreferencesWrapper,
} from "@/test-helpers/react";

// The page sends the keyword alone; the route builds each type's query
// (`allTypesSearchQueries`).
const searchRoute = `*${allTypesSearchPath}`;

type Doc = Record<string, unknown>;
type Payload = Partial<Record<string, { dataType: string; query: string }>>;

function solr(docs: Doc[], numFound = docs.length) {
  return { result: { response: { docs, numFound } } };
}

const influenzaA = {
  taxon_id: "11320",
  taxon_name: "Influenza A virus",
  taxon_rank: "species",
  genomes: 1_900_000,
  lineage_ids: [
    10239, 2559587, 2732396, 2497569, 2497571, 2497577, 2499411, 11308, 197911,
    2955291, 11320,
  ],
  lineage_names: [
    "Viruses",
    "Riboviria",
    "Orthornavirae",
    "Negarnaviricota",
    "Polyploviricotina",
    "Insthoviricetes",
    "Articulavirales",
    "Orthomyxoviridae",
    "Alphainfluenzavirus",
    "Alphainfluenzavirus influenzae",
    "Influenza A virus",
  ],
  lineage_ranks: [
    "acellular root",
    "realm",
    "kingdom",
    "phylum",
    "subphylum",
    "class",
    "order",
    "family",
    "genus",
    "species",
    "no rank",
  ],
};

const influenzaMatches = {
  taxonomy: solr(
    [
      influenzaA,
      { taxon_id: "11520", taxon_name: "Influenza B virus", genomes: 42 },
    ],
    2,
  ),
  // The route's count for the top taxon, which the page shows instead of the stored `genomes`.
  "taxonGenomes:11320": solr([], 1_870_000),
  genome: solr(
    [
      {
        genome_id: "11320.1",
        genome_name: "Influenza A virus A/Ohio/1/2020",
        host_name: "Human",
        isolation_country: "USA",
        collection_year: 2020,
      },
    ],
    12,
  ),
  experiment: solr([{ exp_id: "00042", exp_title: "RNA response" }]),
  epitope: solr([], 0),
};

function respondWith(
  body: Record<string, unknown>,
  onRequest?: (payload: Payload) => void,
) {
  server.use(
    http.post(searchRoute, async ({ request }) => {
      const { keyword } = (await request.json()) as { keyword: string };
      onRequest?.(allTypesSearchQueries(keyword));
      return HttpResponse.json(body);
    }),
  );
}

function renderResults(
  query: string,
  props: Partial<Parameters<typeof SearchResults>[0]> = {},
  preferences: Parameters<typeof createUiPreferencesWrapper>[0] = {},
) {
  const Queries = createQueryClientWrapper();
  const Preferences = createUiPreferencesWrapper(preferences);
  return render(<SearchResults query={query} {...props} />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AuthBoundary user={null}>
        <Queries>
          <Preferences>
            <main>{children}</main>
          </Preferences>
        </Queries>
      </AuthBoundary>
    ),
  });
}

function timeline() {
  return within(screen.getByRole("navigation", { name: "Data types" }));
}

async function findTimeline() {
  return within(
    await screen.findByRole("navigation", { name: "Data types" }),
  );
}

function header() {
  const element = screen.getByRole("heading", { level: 1 }).closest("header");
  if (!element) throw new Error("No page header");
  return within(element);
}

/** The page's one scroller: the root `SearchResults` renders into `main`. */
function scroller(): HTMLElement {
  const area = screen.getByRole("main").firstElementChild;
  if (!(area instanceof HTMLElement)) throw new Error("No scroll area");
  return area;
}

/** jsdom lays nothing out: give the scroller and a card a geometry. */
function layOut(area: HTMLElement, cardId: string, cardTop: number) {
  Object.defineProperty(area, "scrollHeight", {
    configurable: true,
    value: 5000,
  });
  Object.defineProperty(area, "clientHeight", {
    configurable: true,
    value: 800,
  });
  const card = document.getElementById(cardId);
  if (!card) throw new Error(`No card ${cardId}`);
  card.getBoundingClientRect = () => ({ top: cardTop }) as DOMRect;
  return card;
}

function timelineNodes() {
  return timeline()
    .getAllByRole("button")
    .filter((button) => button.hasAttribute("data-node"));
}

describe("SearchResults", () => {
  const scrollTo = vi.fn();
  // Restored exactly as found: jsdom may not define element scrolling at all.
  const ownScrollTo = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "scrollTo",
  );
  let reducedMotion = false;

  beforeEach(() => {
    scrollTo.mockClear();
    reducedMotion = false;
    Element.prototype.scrollTo = scrollTo;
    // jsdom has no matchMedia; a timeline jump reads the motion preference.
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: reducedMotion }),
    });
    // Nor ResizeObserver, which the timeline uses to follow "Show more".
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    if (ownScrollTo)
      Object.defineProperty(Element.prototype, "scrollTo", ownScrollTo);
    else Reflect.deleteProperty(Element.prototype, "scrollTo");
    Reflect.deleteProperty(window, "matchMedia");
    vi.unstubAllGlobals();
  });

  it("shows a card for each type with matches, and greys out the rest in the timeline", async () => {
    respondWith(influenzaMatches);

    renderResults("influenza");

    expect(
      await screen.findByText("15 records across 3 data types"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Data types", "Taxa", "Genomes", "Experiments"]);
    expect(
      timeline().getByRole("button", { name: "Genomes 12 matches" }),
    ).toHaveTextContent("12");
    expect(
      timeline().getByRole("button", { name: "Epitopes No matches" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("link", { name: "View all genomes" }),
    ).toHaveAttribute("href", "/genome?keyword=influenza");
    // A type without matches has no card, so the page says so in words.
    expect(screen.getByText(/^No matches in /)).toHaveTextContent(
      /^No matches in Strains, .*Epitopes, .* or Serology\.$/,
    );
  });

  it("leads with the best-matching taxon and links into its views", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");

    // The best match is the header card's foot, not a card of its own.
    await screen.findByRole("region", { name: "Best match" });
    const match = within(header().getByRole("region", { name: "Best match" }));
    expect(match.getByText(/1,870,000 genomes/)).toHaveTextContent(
      "Species · 1,870,000 genomes · Taxon ID 11320",
    );
    expect(match.getByTitle(/› Orthomyxoviridae ›/)).toBeInTheDocument();
    // The Taxa table's Lineage cell carries the taxon breadcrumb's trail: only
    // the phylum-to-species ranks, so the root, realm, kingdom, subphylum and
    // the unranked leaf are dropped.
    expect(
      within(screen.getByRole("region", { name: "Taxa" })).getAllByTitle(
        "Negarnaviricota › Insthoviricetes › Articulavirales › Orthomyxoviridae › Alphainfluenzavirus › Alphainfluenzavirus influenzae",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      match.getByRole("link", { name: /Open taxon view/ }),
    ).toHaveAttribute("href", "/taxonomy/11320");

    await user.click(match.getByRole("button", { name: /Explore taxon/ }));
    expect(
      await screen.findByRole("menuitem", { name: "Genomes" }),
    ).toHaveAttribute("href", "/taxonomy/11320?tab=genomes");
    expect(
      screen.queryByRole("menuitem", { name: "Strains" }),
    ).not.toBeInTheDocument();
  });

  it("links results to their member pages without coercing IDs", async () => {
    respondWith(influenzaMatches);

    renderResults("influenza");

    expect(
      await screen.findByRole("link", { name: "Influenza B virus" }),
    ).toHaveAttribute("href", "/taxonomy/11520");
    expect(
      screen.getByRole("link", { name: "Influenza A virus A/Ohio/1/2020" }),
    ).toHaveAttribute("href", "/genome/11320.1");
    expect(screen.getByRole("link", { name: "RNA response" })).toHaveAttribute(
      "href",
      "/experiment/00042",
    );
  });

  it.each([
    // Legacy quotes an id-like word: keyword("Rv0001") is 4 features,
    // keyword(Rv0001) 341,272.
    ["Rv0001", "keyword(%22Rv0001%22)", "/feature?keyword=%22Rv0001%22"],
    [
      "kinase not hypothetical",
      "and(keyword(kinase),not(keyword(hypothetical)))",
      "/feature?keyword=kinase+NOT+hypothetical",
    ],
    // A quote left open closes at the end of the text: the phrase matches
    // 16,285,620 features, not 22,504,678.
    [
      '"DNA polymerase',
      "keyword(%22DNA%20polymerase%22)",
      "/feature?keyword=%22DNA+polymerase%22",
    ],
  ])(
    "counts %j as the list it links to searches",
    async (query, expectedRql, expectedHref) => {
      let payload: Payload = {};
      respondWith({ genome_feature: solr([], 4) }, (body) => {
        payload = body;
      });

      renderResults(query);

      expect(
        await screen.findByRole("link", { name: "View all features" }),
      ).toHaveAttribute("href", expectedHref);
      expect(payload.genome_feature?.query.split("&")[0]).toBe(expectedRql);
    },
  );

  it.each(['""', "OR", ":/"])(
    "sends no search for %j, which has no terms",
    async (query) => {
      // `""` would become and(), which the Data API rejects with HTTP 500.
      const requested = vi.fn();
      respondWith({}, requested);

      renderResults(query);

      expect(await screen.findByText("No results found")).toBeInTheDocument();
      expect(requested).not.toHaveBeenCalled();
    },
  );

  it("says so when nothing matches", async () => {
    respondWith({ taxonomy: solr([], 0), genome: solr([], 0) });

    renderResults("zzznoresults");

    expect(await screen.findByText("No results found")).toBeInTheDocument();
    // Without a card there is nothing to track, so no timeline either.
    expect(
      screen.queryByRole("navigation", { name: "Data types" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Jump to a data type" }),
    ).not.toBeInTheDocument();
  });

  describe("display text", () => {
    function captureKeyword() {
      const keywords: string[] = [];
      server.use(
        http.post(searchRoute, async ({ request }) => {
          const { keyword } = (await request.json()) as { keyword: string };
          keywords.push(keyword);
          return HttpResponse.json({ taxonomy: solr([], 0) });
        }),
      );
      return keywords;
    }

    it.each([
      ["SARS-CoV-2", 'SARS CoV "2"'],
      ["HIV-1", 'HIV "1"'],
    ])(
      "heads the results with the typed %s, not the normalized text",
      async (typed, normalized) => {
        const keywords = captureKeyword();

        renderResults(normalized, { displayQuery: typed });

        expect(await screen.findByText("No results found")).toBeInTheDocument();
        expect(
          screen.getByRole("heading", { level: 1 }),
        ).toHaveTextContent(`Results for ${typed}`);
        expect(header().getByText(typed)).toBeInTheDocument();
        expect(screen.queryByText(normalized, { exact: false })).toBeNull();
        // The search itself still runs on the normalized keyword.
        expect(keywords).toEqual([normalized]);
      },
    );

    it("shows the typed text in the no-match card too", async () => {
      captureKeyword();

      renderResults('SARS CoV "2"', { displayQuery: "SARS-CoV-2" });

      expect(
        await screen.findByText(/No DXKB data type matches/),
      ).toHaveTextContent("No DXKB data type matches “SARS-CoV-2”.");
    });

    it("shows the typed text while the search is still loading", async () => {
      captureKeyword();

      renderResults('HIV "1"', { displayQuery: "HIV-1" });

      expect(
        screen.getByText("Searching every DXKB data type…"),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Results for HIV-1",
      );
      expect(await screen.findByText("No results found")).toBeInTheDocument();
    });

    it("renders typed markup as text", async () => {
      captureKeyword();

      renderResults("b", { displayQuery: "<b>b</b>-1" });

      expect(await screen.findByText("No results found")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Results for <b>b</b>-1",
      );
      expect(screen.getByRole("heading", { level: 1 }).querySelector("b")).toBeNull();
    });

    it("echoes the normalized keyword when no display text is given", async () => {
      captureKeyword();

      renderResults('SARS CoV "2"');

      expect(await screen.findByText("No results found")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        'Results for SARS CoV "2"',
      );
      expect(
        screen.getByText(/No DXKB data type matches/),
      ).toHaveTextContent('No DXKB data type matches “SARS CoV "2"”.');
    });

    it("falls back to the keyword for blank display text", async () => {
      captureKeyword();

      renderResults("influenza", { displayQuery: "" });

      expect(await screen.findByText("No results found")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Results for influenza",
      );
    });
  });

  it("shows the request's own error when the search fails", async () => {
    server.use(
      http.post(searchRoute, () => HttpResponse.json({}, { status: 502 })),
    );

    renderResults("influenza");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Search request failed with status 502",
    );
    expect(
      screen.queryByRole("navigation", { name: "Data types" }),
    ).not.toBeInTheDocument();
  });

  it("shows the route's reason for an outage, and retries it with the error kept on screen", async () => {
    const user = userEvent.setup();
    const outage =
      "The BV-BRC data service did not respond (connection timed out after 10 s).";
    let release: () => void = () => undefined;
    let calls = 0;
    server.use(
      http.post(searchRoute, async () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: outage, code: "upstream_timeout" },
            { status: 504 },
          );
        }
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(influenzaMatches);
      }),
    );

    renderResults("influenza");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Search results could not be loaded");
    expect(alert).toHaveTextContent(outage);
    expect(header().getByText("Search unavailable")).toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    const retrying = await within(alert).findByRole("button", {
      name: "Retrying…",
    });
    expect(retrying).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(outage);
    expect(header().getByText("Retrying the search…")).toBeInTheDocument();
    expect(calls).toBe(2);

    release();

    expect(
      await screen.findByRole("heading", { name: "Experiments" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the kept error with the retry's own failure", async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.post(searchRoute, () => {
        calls += 1;
        return HttpResponse.json(
          { error: `Attempt ${String(calls)} failed.`, code: "upstream_error" },
          { status: 502 },
        );
      }),
    );

    renderResults("influenza");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Attempt 1 failed.");
    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Attempt 2 failed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it.each([
    [
      "genome_feature",
      [
        {
          feature_id: "PATRIC.2993654.5.NZ_CP110845.CDS.3630673.3632691.rev",
          patric_id: "fig|2993654.5.peg.3197",
          genome_id: "2993654.5",
          product: "First kinase",
        },
        {
          feature_id: "PATRIC.2993654.5.NZ_CP110845.CDS.4861332.4862867.rev",
          patric_id: "fig|2993654.5.peg.4297",
          genome_id: "2993654.5",
          product: "Second kinase",
        },
      ],
    ],
    [
      "experiment",
      [
        { exp_id: "103660", genome_id: ["511145.12"], exp_name: "First kinase" },
        { exp_id: "98862", genome_id: ["511145.12"], exp_name: "Second kinase" },
      ],
    ],
    [
      "protein_structure",
      [
        { genome_id: "83332.12", pdb_id: "1ABC", title: "First kinase" },
        { genome_id: "83332.12", pdb_id: "2DEF", title: "Second kinase" },
      ],
    ],
  ])("keys %s results by their own ID", async (dataType, docs) => {
    respondWith({ [dataType]: solr(docs) });

    renderResults("kinase");

    expect(await screen.findByText("First kinase")).toBeInTheDocument();
    expect(screen.getByText("Second kinase")).toBeInTheDocument();
    const consoleErrors = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(consoleErrors).not.toContain("same key");
  });

  it("shows a type's five more rows without another request", async () => {
    let requests = 0;
    respondWith(
      {
        genome: solr(
          Array.from({ length: 10 }, (_, index) => ({
            genome_id: `11320.${String(index + 1)}`,
            genome_name: `Genome ${String(index + 1)}`,
          })),
          12,
        ),
      },
      () => {
        requests += 1;
      },
    );
    const user = userEvent.setup();

    renderResults("influenza");

    const sixth = (await screen.findByText("Genome 6")).closest("tr");
    expect(sixth).toHaveAttribute("inert");
    expect(sixth).toHaveClass("collapse");
    expect(screen.getByText("Genome 5").closest("tr")).not.toHaveAttribute(
      "inert",
    );

    await user.click(
      screen.getByRole("button", { name: "Show 5 more genomes" }),
    );
    expect(sixth).not.toHaveAttribute("inert");
    expect(screen.getByText("Genome 10").closest("tr")).not.toHaveClass(
      "collapse",
    );

    await user.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(sixth).toHaveAttribute("inert");
    expect(requests).toBe(1);
  });

  it("moves between the shown results with the arrow keys, across cards", async () => {
    respondWith({
      genome: solr(
        Array.from({ length: 6 }, (_, index) => ({
          genome_id: `11320.${String(index + 1)}`,
          genome_name: `Genome ${String(index + 1)}`,
        })),
      ),
      experiment: solr([{ exp_id: "00042", exp_title: "RNA response" }]),
    });
    const user = userEvent.setup();

    renderResults("influenza");

    (await screen.findByText("Genome 5")).focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("RNA response")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByText("Genome 5")).toHaveFocus();

    // From a card's own controls, to the nearest shown result.
    const openList = screen.getByRole("link", {
      name: "View all experiments",
    });
    openList.focus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByText("Genome 5")).toHaveFocus();
    openList.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("RNA response")).toHaveFocus();

    const showMore = screen.getByRole("button", { name: "Show 1 more genomes" });
    showMore.focus();
    await user.keyboard("{ArrowUp}");
    expect(screen.getByText("Genome 5")).toHaveFocus();
    showMore.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("RNA response")).toHaveFocus();

    expect(
      fireEvent.keyDown(screen.getByText("RNA response"), { key: "ArrowDown" }),
    ).toBe(true);
  });

  it("scrolls one area that ends in the site footer, with the timeline pinned in it", async () => {
    respondWith(influenzaMatches);

    renderResults("influenza");
    await findTimeline();

    const area = scroller();
    expect(area).toHaveClass("overflow-y-auto");
    expect(area.lastElementChild).toBe(screen.getByText("Site footer"));
    expect(
      screen.getByRole("navigation", { name: "Data types" }),
    ).toHaveClass("sticky");
    expect(
      screen.getByRole("button", { name: "Jump to a data type" }).closest(".sticky"),
    ).not.toBeNull();
  });

  it("jumps to a card from the timeline, leaving a gap above it, and marks it current", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    const nav = await findTimeline();
    const area = scroller();
    const genomes = layOut(area, "search-genome", 600);

    await user.click(nav.getByRole("button", { name: "Genomes 12 matches" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 588, behavior: "smooth" });
    expect(scrollTo.mock.contexts).toContain(area);
    expect(
      nav.getByRole("button", { name: "Genomes 12 matches" }),
    ).toHaveAttribute("aria-current", "location");
    expect(nav.getAllByRole("button", { current: "location" })).toHaveLength(1);
    expect(genomes).toHaveAttribute("data-flash");
    // A pointer jump leaves focus where it was.
    expect(screen.getByRole("heading", { name: "Genomes" })).not.toHaveFocus();
  });

  it("does nothing for a data type without matches", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    const nav = await findTimeline();

    await user.click(nav.getByRole("button", { name: "Epitopes No matches" }));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("jumps without the smooth scroll for a user who asks for reduced motion", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();
    reducedMotion = true;

    renderResults("influenza");
    const nav = await findTimeline();
    layOut(scroller(), "search-genome", 600);

    await user.click(nav.getByRole("button", { name: "Genomes 12 matches" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 588, behavior: "auto" });
  });

  it("stops a jump from the phone bar's menu below the bar", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    await findTimeline();
    layOut(scroller(), "search-genome", 600);
    const jumpMenu = screen.getByRole("button", { name: "Jump to a data type" });
    const bar = jumpMenu.closest(".sticky");
    if (!(bar instanceof HTMLElement)) throw new Error("No phone bar");
    Object.defineProperty(bar, "offsetHeight", { configurable: true, value: 76 });

    await user.click(jumpMenu);
    expect(
      await screen.findByRole("menuitem", { name: /Epitopes/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("menuitem", { name: /Genomes/ }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 512, behavior: "smooth" });
    // A pointer pick returns focus to the menu's button, as menus do.
    await waitFor(() => {
      expect(jumpMenu).toHaveFocus();
    });
  });

  it("hands focus to the card's heading after a keyboard pick in the phone bar's menu", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    await findTimeline();
    layOut(scroller(), "search-genome", 600);
    const jumpMenu = screen.getByRole("button", { name: "Jump to a data type" });

    jumpMenu.focus();
    await user.keyboard("{Enter}");
    const genomes = await screen.findByRole("menuitem", { name: /Genomes/ });
    genomes.focus();
    await user.keyboard("{Enter}");

    expect(scrollTo).toHaveBeenCalledWith({ top: 588, behavior: "smooth" });
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Genomes" })).toHaveFocus();
    });
  });

  it("names the card being read in the phone bar and jumps from its nodes", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    await findTimeline();
    layOut(scroller(), "search-taxonomy", 300);
    const nodes = within(
      screen.getByRole("list", { name: "Data types on this page" }),
    );

    await user.click(nodes.getByRole("button", { name: "Taxa, 2 matches" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 288, behavior: "smooth" });
    const bar = nodes.getByRole("button", { name: "Taxa, 2 matches" }).closest(".sticky");
    expect(bar).toHaveTextContent("Taxa · 1 of 3");
    expect(nodes.getByRole("img", { name: "Epitopes, no matches" })).toBeInTheDocument();
  });

  it("is one tab stop whose nodes the arrow keys move between, and Enter jumps to the card's heading", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    await findTimeline();
    layOut(scroller(), "search-genome", 600);

    const nodes = timelineNodes();
    expect(nodes.filter((node) => node.tabIndex === 0)).toHaveLength(1);
    nodes[0].focus();
    await user.keyboard("{ArrowDown}");
    expect(nodes[1]).toHaveFocus();
    expect(nodes[1]).toHaveAttribute("tabindex", "0");
    expect(nodes[0]).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{End}");
    expect(nodes[9]).toHaveFocus();
    await user.keyboard("{Home}{ArrowDown}");
    expect(nodes[1]).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(scrollTo).toHaveBeenCalledWith({ top: 588, behavior: "smooth" });
    expect(screen.getByRole("heading", { name: "Genomes" })).toHaveFocus();
  });

  it("collapses the timeline to its icons, and starts collapsed from the shared preference", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    const { unmount } = renderResults("influenza");
    const nav = await screen.findByRole("navigation", { name: "Data types" });
    expect(nav).not.toHaveAttribute("data-collapsed");

    await user.click(
      within(nav).getByRole("button", { name: "Collapse the data type timeline" }),
    );

    await waitFor(() => {
      expect(nav).toHaveAttribute("data-collapsed");
    });
    expect(
      within(nav).getByRole("button", { name: "Expand the data type timeline" }),
    ).toHaveAttribute("aria-expanded", "false");
    unmount();

    renderResults("influenza", {}, { viewNavCollapsed: true });
    expect(
      await screen.findByRole("navigation", { name: "Data types" }),
    ).toHaveAttribute("data-collapsed");
  });

  it("hands its scroller to the back/forward restore once, however often it re-renders", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();
    const restore = vi.mocked(restoreHistoryScroll);
    restore.mockClear();

    renderResults("influenza");
    const nav = await findTimeline();
    layOut(scroller(), "search-genome", 600);
    await user.click(nav.getByRole("button", { name: "Genomes 12 matches" }));
    await user.click(
      nav.getByRole("button", { name: "Collapse the data type timeline" }),
    );

    // A re-attach after a back step writes the saved offset again, which
    // would cancel the jump above.
    expect(restore).toHaveBeenCalledTimes(1);
    expect(restore).toHaveBeenCalledWith(scroller());
  });

  it("marks the page scrolled, and goes back to the top from the timeline", async () => {
    respondWith(influenzaMatches);
    const user = userEvent.setup();

    renderResults("influenza");
    const nav = await findTimeline();
    const area = scroller();
    expect(area).not.toHaveAttribute("data-scrolled");

    area.scrollTop = 300;
    fireEvent.scroll(area);

    await waitFor(() => {
      expect(area).toHaveAttribute("data-scrolled");
    });
    await user.click(nav.getByRole("button", { name: "Back to top" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });
});
