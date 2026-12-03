import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RowSelectionState, SortingState } from "@tanstack/react-table";
import {
  applyHitDetails,
  type BlastHitDetail,
} from "@/lib/blast/hit-details";
import {
  formatEvalue,
  parseBlastOutput,
} from "@/lib/blast/parse-blast-output";
import type { BlastHit, BlastHsp } from "@/lib/blast/types";
import sample from "@/lib/blast/__tests__/fixtures/blast-out.sample.json";
import { tableLayoutStorageKey } from "@/lib/table-layout";
import {
  BlastHitsTable,
  blastCopyColumns,
  blastTableRows,
  defaultBlastSorting,
  hitTableLayoutKey,
  useHitTableLayout,
} from "../blast-hits-table";

// Every row renders: jsdom has no layout for the real virtualizer to measure.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({
    count,
    estimateSize,
  }: {
    count: number;
    estimateSize: () => number;
  }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * estimateSize(),
        size: estimateSize(),
        end: (index + 1) * estimateSize(),
        key: index,
        lane: 0,
      })),
    getTotalSize: () => count * estimateSize(),
    measure: vi.fn(),
  }),
}));

// DataTable measures column text on a canvas, which jsdom does not implement.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

const layoutStorageKey = tableLayoutStorageKey(hitTableLayoutKey);

beforeEach(() => {
  localStorage.clear();
});

/** What the hit table's saved layout holds now. */
function savedLayout(): unknown {
  return JSON.parse(localStorage.getItem(layoutStorageKey) ?? "null");
}

const sampleHits = parseBlastOutput(sample, null).hits;

function hsp(overrides: Partial<BlastHsp> = {}): BlastHsp {
  return {
    num: 1,
    bitScore: 100,
    score: 250,
    evalue: 1e-20,
    identity: 90,
    positive: 95,
    gaps: 0,
    alignLength: 100,
    queryFrom: 1,
    queryTo: 100,
    hitFrom: 1,
    hitTo: 100,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAKQR",
    midline: "MKTAYIAKQR",
    ...overrides,
  };
}

function hit(subjectId: string, overrides: Partial<BlastHit> = {}): BlastHit {
  const queryId = overrides.queryId ?? "q1";
  return {
    key: `${queryId}\t${subjectId}`,
    queryId,
    subjectId,
    queryLength: 100,
    subjectLength: 100,
    identityPercent: 90,
    queryCoverPercent: 100,
    subjectCoverPercent: 100,
    bitScore: 100,
    evalue: 1e-20,
    taxonId: null,
    genomeId: null,
    product: null,
    genomeName: null,
    isFeatureId: subjectId.startsWith("fig|"),
    hsps: [hsp()],
    ...overrides,
  };
}

function detail(overrides: Partial<BlastHitDetail> = {}): BlastHitDetail {
  return {
    featureId: "1033744.3.CDS.357",
    genomeId: "1033744.3",
    genomeName: "Escherichia coli K-12",
    product: "DNA polymerase III subunit beta",
    gene: "dnaN",
    refseqLocusTag: "b3701",
    ...overrides,
  };
}

/**
 * The table as `BlastHitsWorkspace` holds it: sorting and selection are the
 * owner's state, the rows come sorted from `blastTableRows`, and the column
 * layout is `useHitTableLayout`'s.
 */
function TableHarness({
  hits,
  details,
  detailsLoading,
  onOpenAlignment,
  narrowed = false,
}: {
  hits: BlastHit[];
  details: Map<string, BlastHitDetail>;
  detailsLoading: boolean;
  onOpenAlignment: (key: string) => void;
  narrowed?: boolean;
}) {
  const [sorting, setSorting] = useState<SortingState>(defaultBlastSorting);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const tableLayout = useHitTableLayout();
  return (
    <BlastHitsTable
      rows={blastTableRows(hits, details, detailsLoading, sorting)}
      sorting={sorting}
      onSortingChange={setSorting}
      rowSelection={rowSelection}
      onRowSelectionChange={setRowSelection}
      onOpenAlignment={onOpenAlignment}
      tableLayout={tableLayout}
      narrowed={narrowed}
    />
  );
}

function renderTable({
  hits = sampleHits,
  details = new Map<string, BlastHitDetail>(),
  detailsLoading = false,
  onOpenAlignment = vi.fn<(key: string) => void>(),
  narrowed = false,
}: {
  hits?: BlastHit[];
  details?: Map<string, BlastHitDetail>;
  detailsLoading?: boolean;
  onOpenAlignment?: (key: string) => void;
  narrowed?: boolean;
} = {}) {
  return {
    onOpenAlignment,
    ...render(
      <TableHarness
        hits={applyHitDetails(hits, details)}
        details={details}
        detailsLoading={detailsLoading}
        onOpenAlignment={onOpenAlignment}
        narrowed={narrowed}
      />,
    ),
  };
}

/** The header labels, select column left out. */
function headerLabels(): string[] {
  return screen
    .getAllByRole("columnheader")
    .slice(1)
    .map((header) => header.textContent);
}

/** The body rows, header row left out. */
function bodyRows(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

/** One column's visible text per body row, in table order. */
function columnTexts(columnIndex: number): string[] {
  return bodyRows().map(
    (row) => within(row).getAllByRole("cell")[columnIndex].textContent,
  );
}

/** The body row whose Subject ID cell reads `subjectId`. */
function rowOfSubject(subjectId: string): HTMLElement {
  const row = bodyRows().find(
    (candidate) =>
      within(candidate).getAllByRole("cell")[2].textContent === subjectId,
  );
  if (!row) throw new Error(`No row for ${subjectId}`);
  return row;
}

/** Cell 0 is the row's select checkbox. */
const subjectColumn = 2;
const genomeColumn = 3;
const productColumn = 4;
const geneColumn = 5;
const refseqColumn = 6;
const alignLengthColumn = 10;
const subjectLengthColumn = 11;

describe("BlastHitsTable", () => {
  it("orders the columns with Gene and RefSeq locus tag after Product and the two lengths after the covers", () => {
    renderTable();

    expect(
      screen
        .getAllByRole("columnheader")
        .slice(1)
        .map((header) => header.textContent),
    ).toEqual([
      "Query ID",
      "Subject ID",
      "Genome",
      "Product",
      "Gene",
      "RefSeq locus tag",
      "Identity (%)",
      "Query cover (%)",
      "Subject cover (%)",
      "Alignment length",
      "Subject length",
      "Bit score",
      "E value",
      "Alignment",
    ]);
  });

  it("shows one row per hit with its identity, cover, score and E value", () => {
    renderTable({ hits: [hit("fig|1033744.3.peg.357", {
      queryId: "q1",
      identityPercent: 98.75,
      queryCoverPercent: 100,
      subjectCoverPercent: 97.5,
      bitScore: 1297.72,
      evalue: 1.5e-30,
    })] });

    const cells = within(bodyRows()[0]).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual([
      "",
      "q1",
      "fig|1033744.3.peg.357",
      expect.any(String),
      expect.any(String),
      "—",
      "—",
      "98.75",
      "100",
      "97.5",
      "100",
      "100",
      "1297.72",
      formatEvalue(1.5e-30),
      expect.any(String),
    ]);
  });

  it("groups each query's hits, best bit score first, until another column is chosen", () => {
    renderTable();

    const header = (name: RegExp) => screen.getByRole("columnheader", { name });
    expect(header(/^Query ID/)).toHaveAttribute("aria-sort", "ascending");
    expect(header(/^Identity \(%\)/)).toHaveAttribute("aria-sort", "none");
    // The sample's second query (729...) sorts first by name, its three hits best bit score first, then the first query's.
    expect(columnTexts(subjectColumn)).toEqual([
      "fig|1423722.3.peg.1534",
      "fig|910314.3.peg.576",
      "fig|883112.3.peg.633",
      "fig|1033744.3.peg.357",
      "fig|596329.3.peg.454",
      "fig|1339252.3.peg.1662",
    ]);
  });

  it("ranks a query's hits by bit score, not by identity, and keeps the queries apart", () => {
    // A short perfect match (best identity, low score) must not outrank a longer, better alignment, and the
    // queries' hits must not interleave.
    renderTable({
      hits: [
        hit("a-short", { queryId: "q1", identityPercent: 100, bitScore: 40 }),
        hit("b-long", { queryId: "q2", identityPercent: 70, bitScore: 900 }),
        hit("c-long", { queryId: "q1", identityPercent: 85, bitScore: 500 }),
        hit("d-short", { queryId: "q2", identityPercent: 99, bitScore: 60 }),
      ],
    });

    expect(columnTexts(subjectColumn)).toEqual([
      "c-long",
      "a-short",
      "b-long",
      "d-short",
    ]);
  });

  it("re-sorts when a header is pressed, and reverses on a second press", async () => {
    const user = userEvent.setup();
    renderTable();

    // Identity starts largest first, as every score column does.
    await user.click(screen.getByRole("button", { name: "Sort by Identity (%)" }));
    expect(columnTexts(subjectColumn)[0]).toBe("fig|1423722.3.peg.1534");

    await user.click(screen.getByRole("button", { name: "Sort by Identity (%)" }));
    expect(columnTexts(subjectColumn)[0]).toBe("fig|1339252.3.peg.1662");
  });

  it("sorts E values as numbers, not as their text, smallest (best) first on the first press", async () => {
    const user = userEvent.setup();
    renderTable({
      hits: [
        hit("fig|1.1.peg.1", { evalue: 1e-5 }),
        hit("fig|1.1.peg.2", { evalue: 0 }),
        hit("fig|1.1.peg.3", { evalue: 1e-50 }),
        hit("fig|1.1.peg.4", { evalue: 3e-9 }),
      ],
    });

    await user.click(screen.getByRole("button", { name: "Sort by E value" }));
    expect(screen.getByRole("columnheader", { name: /E value/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(columnTexts(subjectColumn)).toEqual([
      "fig|1.1.peg.2",
      "fig|1.1.peg.3",
      "fig|1.1.peg.4",
      "fig|1.1.peg.1",
    ]);

    await user.click(screen.getByRole("button", { name: "Sort by E value" }));
    expect(columnTexts(subjectColumn)).toEqual([
      "fig|1.1.peg.1",
      "fig|1.1.peg.4",
      "fig|1.1.peg.3",
      "fig|1.1.peg.2",
    ]);
  });

  it("starts the score, identity and cover columns with the largest value", async () => {
    const user = userEvent.setup();
    // Each column orders these three hits differently, so a press that sorted by another column would show.
    renderTable({
      hits: [
        hit("fig|1.1.peg.1", { bitScore: 120, identityPercent: 50, queryCoverPercent: 30, subjectCoverPercent: 90 }),
        hit("fig|1.1.peg.2", { bitScore: 900, identityPercent: 70, queryCoverPercent: 10, subjectCoverPercent: 20 }),
        hit("fig|1.1.peg.3", { bitScore: 40, identityPercent: 99, queryCoverPercent: 60, subjectCoverPercent: 50 }),
      ],
    });

    const cases = [
      { label: "Bit score", order: ["2", "1", "3"] },
      { label: "Identity (%)", order: ["3", "2", "1"] },
      { label: "Query cover (%)", order: ["3", "1", "2"] },
      { label: "Subject cover (%)", order: ["1", "3", "2"] },
    ];
    for (const { label, order } of cases) {
      const sortButton = screen.getByRole("button", { name: `Sort by ${label}` });
      await user.click(sortButton);

      expect(sortButton.closest("th")).toHaveAttribute(
        "aria-sort",
        "descending",
      );
      expect(columnTexts(subjectColumn)).toEqual(
        order.map((peg) => `fig|1.1.peg.${peg}`),
      );
    }
  });

  it("starts the product column in A to Z order even while the first row's name is still unknown, with the unknown ones last whichever way it sorts", async () => {
    const user = userEvent.setup();
    const details = new Map([
      ["fig|1.1.peg.1", detail({ product: "Zeta protein", genomeName: "G1" })],
      ["fig|1.1.peg.2", detail({ product: "Alpha protein", genomeName: "G2" })],
    ]);
    // The first row (the first hit; the scores tie) has no product yet.
    renderTable({
      hits: [
        hit("fig|1.1.peg.3", { identityPercent: 99 }),
        hit("fig|1.1.peg.1"),
        hit("fig|1.1.peg.2"),
      ],
      details,
    });

    await user.click(screen.getByRole("button", { name: "Sort by Product" }));
    expect(screen.getByRole("columnheader", { name: /Product/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(columnTexts(subjectColumn)).toEqual([
      "fig|1.1.peg.2",
      "fig|1.1.peg.1",
      "fig|1.1.peg.3",
    ]);

    await user.click(screen.getByRole("button", { name: "Sort by Product" }));
    expect(columnTexts(subjectColumn)).toEqual([
      "fig|1.1.peg.1",
      "fig|1.1.peg.2",
      "fig|1.1.peg.3",
    ]);
  });

  it("selects a row with its checkbox or a click, and adds a row with Ctrl", async () => {
    const user = userEvent.setup();
    renderTable({ hits: [hit("fig|1.1.peg.1"), hit("fig|1.1.peg.2"), hit("fig|1.1.peg.3")] });
    const states = () => bodyRows().map((row) => row.getAttribute("data-state"));

    await user.click(within(bodyRows()[0]).getByRole("checkbox"));
    expect(states()).toEqual(["selected", null, null]);

    await user.click(within(bodyRows()[1]).getAllByRole("cell")[1]);
    expect(states()).toEqual([null, "selected", null]);

    await user.keyboard("{Control>}");
    await user.click(within(bodyRows()[2]).getAllByRole("cell")[1]);
    await user.keyboard("{/Control}");
    expect(states()).toEqual([null, "selected", "selected"]);
  });

  it("selects every hit from the header checkbox: all hits are one page", async () => {
    const user = userEvent.setup();
    renderTable();

    await user.click(
      screen.getByRole("checkbox", { name: "Select all rows on this page" }),
    );

    expect(bodyRows().map((row) => row.getAttribute("data-state"))).toEqual(
      sampleHits.map(() => "selected"),
    );
  });

  describe("subject links", () => {
    it("links a fig| subject to its feature page by feature_id once the lookup returned it", () => {
      renderTable({
        hits: [hit("fig|1033744.3.peg.357")],
        details: new Map([["fig|1033744.3.peg.357", detail()]]),
      });

      expect(
        screen.getByRole("link", { name: "fig|1033744.3.peg.357" }),
      ).toHaveAttribute("href", "/feature/1033744.3.CDS.357");
    });

    it("links a fig| subject by its own id until the lookup returns (the feature page resolves a BRC id)", () => {
      renderTable({
        hits: [hit("fig|1033744.3.peg.357")],
        detailsLoading: true,
      });

      expect(
        screen.getByRole("link", { name: "fig|1033744.3.peg.357" }),
      ).toHaveAttribute("href", "/feature/fig%7C1033744.3.peg.357");
    });

    it("shows a subject that is not a fig| id as plain text", () => {
      renderTable({ hits: [hit("WP_000001.1")] });

      expect(screen.getByText("WP_000001.1")).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "WP_000001.1" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("while the lookup is running", () => {
    it("links the genome from the id in the fig| id at once, with a placeholder for its name", () => {
      renderTable({
        hits: [hit("fig|1033744.3.peg.357", { genomeId: "1033744.3" })],
        detailsLoading: true,
      });

      expect(
        screen.getByRole("link", { name: "Genome 1033744.3, name loading" }),
      ).toHaveAttribute("href", "/genome/1033744.3");
      expect(screen.getByText("Loading product")).toBeInTheDocument();
    });

    it("shows the names, not placeholders, once they arrive", () => {
      renderTable({
        hits: [hit("fig|1033744.3.peg.357", { genomeId: "1033744.3" })],
        details: new Map([["fig|1033744.3.peg.357", detail()]]),
      });

      expect(
        screen.getByRole("link", { name: "Escherichia coli K-12" }),
      ).toHaveAttribute("href", "/genome/1033744.3");
      expect(
        screen.getByText("DNA polymerase III subunit beta"),
      ).toBeInTheDocument();
      expect(screen.queryByText("Loading product")).not.toBeInTheDocument();
    });

    it("keeps a product the job's metadata gave while the genome name loads", () => {
      renderTable({
        hits: [
          hit("fig|1033744.3.peg.357", {
            genomeId: "1033744.3",
            product: "from the job",
          }),
        ],
        detailsLoading: true,
      });

      expect(screen.getByText("from the job")).toBeInTheDocument();
      expect(screen.queryByText("Loading product")).not.toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /name loading/ }),
      ).toBeInTheDocument();
    });

    it("names the genome placeholder of a fig| hit with no genome id yet, and shows none for a subject that is not looked up", () => {
      renderTable({
        hits: [hit("fig|1.1.peg.1"), hit("WP_000001.1")],
        detailsLoading: true,
      });

      expect(screen.getAllByText("Loading genome name")).toHaveLength(1);
      expect(screen.getAllByText("Loading product")).toHaveLength(1);
      const customCells = within(rowOfSubject("WP_000001.1")).getAllByRole("cell");
      expect(customCells[genomeColumn]).toHaveTextContent("—");
      expect(customCells[productColumn]).toHaveTextContent("—");
    });
  });

  describe("after a lookup that found nothing, or failed", () => {
    it("shows a dash for the product and genome name, and keeps the genome link", () => {
      renderTable({
        hits: [hit("fig|1033744.3.peg.357", { genomeId: "1033744.3" })],
      });

      const link = screen.getByRole("link", { name: "Genome 1033744.3" });
      expect(link).toHaveAttribute("href", "/genome/1033744.3");
      expect(link).toHaveTextContent("—");
      const cells = within(bodyRows()[0]).getAllByRole("cell");
      expect(cells[productColumn]).toHaveTextContent("—");
    });

    it("shows a plain dash, with no link, when the genome id is unknown too", () => {
      renderTable({ hits: [hit("WP_000001.1")] });

      const cells = within(bodyRows()[0]).getAllByRole("cell");
      expect(cells[genomeColumn]).toHaveTextContent("—");
      expect(within(cells[genomeColumn]).queryByRole("link")).not.toBeInTheDocument();
    });
  });

  describe("the gene, locus tag and length columns", () => {
    /** A first HSP of `alignLength`, over a subject of `subjectLength`. */
    function lengthHit(
      subjectId: string,
      alignLength: number,
      subjectLength: number,
    ): BlastHit {
      return hit(subjectId, {
        subjectLength,
        hsps: [hsp({ alignLength })],
      });
    }

    it("shows the lookup's gene and RefSeq locus tag, and the real fixture's alignment and subject lengths", () => {
      const details = new Map(
        sampleHits.map((entry, index) => [
          entry.subjectId,
          detail({
            gene: `gene${String(index)}`,
            refseqLocusTag: `RS${String(index)}`,
          }),
        ]),
      );
      renderTable({ details });

      // Table order is the default sort (queries by name, each query's hits best bit score first): query 2's three hits (279 aligned residues of 639), then query 1's (639 of 639).
      expect(columnTexts(subjectColumn)).toEqual(
        [3, 4, 5, 0, 1, 2].map((index) => sampleHits[index].subjectId),
      );
      expect(columnTexts(geneColumn)).toEqual(
        [3, 4, 5, 0, 1, 2].map((index) => `gene${String(index)}`),
      );
      expect(columnTexts(refseqColumn)).toEqual(
        [3, 4, 5, 0, 1, 2].map((index) => `RS${String(index)}`),
      );
      expect(columnTexts(alignLengthColumn)).toEqual([
        "279",
        "279",
        "279",
        "639",
        "639",
        "639",
      ]);
      expect(columnTexts(subjectLengthColumn)).toEqual(Array(6).fill("639"));
    });

    it("reads the alignment length from the first HSP and the subject length from the hit", () => {
      renderTable({
        hits: [
          hit("fig|1.1.peg.1", {
            subjectLength: 366,
            hsps: [hsp({ alignLength: 120 }), hsp({ num: 2, alignLength: 40, bitScore: 500 })],
          }),
        ],
      });

      const cells = within(bodyRows()[0]).getAllByRole("cell");
      expect(cells[alignLengthColumn]).toHaveTextContent("120");
      expect(cells[subjectLengthColumn]).toHaveTextContent("366");
    });

    it("shows a dash for a gene and a locus tag the lookup did not return", () => {
      renderTable({
        hits: [hit("fig|1.1.peg.1"), hit("WP_000001.1")],
        details: new Map([
          ["fig|1.1.peg.1", detail({ gene: null, refseqLocusTag: null })],
        ]),
      });

      for (const row of bodyRows()) {
        const cells = within(row).getAllByRole("cell");
        expect(cells[geneColumn]).toHaveTextContent("—");
        expect(cells[refseqColumn]).toHaveTextContent("—");
      }
    });

    it("shows placeholders for the gene and the locus tag of a fig| hit while the lookup runs, and the values once they arrive", () => {
      const subject = "fig|1033744.3.peg.357";
      const { rerender, onOpenAlignment } = renderTable({
        hits: [hit(subject), hit("WP_000001.1")],
        detailsLoading: true,
      });

      expect(screen.getAllByText("Loading gene")).toHaveLength(1);
      expect(screen.getAllByText("Loading RefSeq locus tag")).toHaveLength(1);
      // A subject that is not looked up never waits for a name.
      const customCells = within(rowOfSubject("WP_000001.1")).getAllByRole("cell");
      expect(customCells[geneColumn]).toHaveTextContent("—");
      expect(customCells[refseqColumn]).toHaveTextContent("—");

      const details = new Map([[subject, detail()]]);
      rerender(
        <TableHarness
          hits={applyHitDetails([hit(subject), hit("WP_000001.1")], details)}
          details={details}
          detailsLoading={false}
          onOpenAlignment={onOpenAlignment}
        />,
      );

      expect(screen.queryByText("Loading gene")).not.toBeInTheDocument();
      expect(screen.queryByText("Loading RefSeq locus tag")).not.toBeInTheDocument();
      const cells = within(rowOfSubject(subject)).getAllByRole("cell");
      expect(cells[geneColumn]).toHaveTextContent("dnaN");
      expect(cells[refseqColumn]).toHaveTextContent("b3701");
    });

    it.each([
      {
        label: "Alignment length",
        alignLengths: [20, 300, 100],
        subjectLengths: [100, 100, 100],
        largestFirst: ["fig|1.1.peg.2", "fig|1.1.peg.3", "fig|1.1.peg.1"],
      },
      {
        label: "Subject length",
        alignLengths: [100, 100, 100],
        subjectLengths: [900, 150, 400],
        largestFirst: ["fig|1.1.peg.1", "fig|1.1.peg.3", "fig|1.1.peg.2"],
      },
    ])(
      "starts $label with the largest value, and reverses on a second press",
      async ({ label, alignLengths, subjectLengths, largestFirst }) => {
        const user = userEvent.setup();
        renderTable({
          hits: alignLengths.map((alignLength, index) =>
            lengthHit(
              `fig|1.1.peg.${String(index + 1)}`,
              alignLength,
              subjectLengths[index],
            ),
          ),
        });

        await user.click(screen.getByRole("button", { name: `Sort by ${label}` }));
        expect(
          screen.getByRole("columnheader", { name: new RegExp(label) }),
        ).toHaveAttribute("aria-sort", "descending");
        expect(columnTexts(subjectColumn)).toEqual(largestFirst);

        await user.click(screen.getByRole("button", { name: `Sort by ${label}` }));
        expect(columnTexts(subjectColumn)).toEqual([...largestFirst].reverse());
      },
    );

    it("sorts lengths as numbers, not as text", async () => {
      const user = userEvent.setup();
      renderTable({
        hits: [
          lengthHit("fig|1.1.peg.1", 9, 100),
          lengthHit("fig|1.1.peg.2", 100, 100),
          lengthHit("fig|1.1.peg.3", 25, 100),
        ],
      });

      await user.click(screen.getByRole("button", { name: "Sort by Alignment length" }));

      expect(columnTexts(alignLengthColumn)).toEqual(["100", "25", "9"]);
    });

    it.each([
      // Peg 1, 2 and 3 carry these values; 4 carries none.
      ["Gene", "gene", ["zipA", "dnaN", "recA"], [2, 3, 1]],
      // Numbers inside a locus tag compare as numbers: b0002 before b0010 before b0100.
      ["RefSeq locus tag", "refseqLocusTag", ["b0010", "b0002", "b0100"], [2, 1, 3]],
    ] as const)(
      "starts %s in A to Z order, with the unknown ones last whichever way it sorts",
      async (label, field, values, ascendingPegs) => {
        const user = userEvent.setup();
        const details = new Map([
          ["fig|1.1.peg.1", detail({ [field]: values[0] })],
          ["fig|1.1.peg.2", detail({ [field]: values[1] })],
          ["fig|1.1.peg.3", detail({ [field]: values[2] })],
          // The lookup found this feature, but it has no gene or locus tag.
          ["fig|1.1.peg.4", detail({ [field]: null })],
        ]);
        renderTable({
          hits: [
            hit("fig|1.1.peg.4", { identityPercent: 99 }),
            hit("fig|1.1.peg.1"),
            hit("fig|1.1.peg.2"),
            hit("fig|1.1.peg.3"),
          ],
          details,
        });
        const ascending = ascendingPegs.map(
          (peg) => `fig|1.1.peg.${String(peg)}`,
        );

        await user.click(screen.getByRole("button", { name: `Sort by ${label}` }));
        expect(
          screen.getByRole("columnheader", { name: new RegExp(label) }),
        ).toHaveAttribute("aria-sort", "ascending");
        expect(columnTexts(subjectColumn)).toEqual([...ascending, "fig|1.1.peg.4"]);

        await user.click(screen.getByRole("button", { name: `Sort by ${label}` }));
        expect(columnTexts(subjectColumn)).toEqual([
          ...ascending.reverse(),
          "fig|1.1.peg.4",
        ]);
      },
    );
  });

  describe("alignments", () => {
    it("asks its owner for a row's alignment from the row's button, and does not select the row", async () => {
      const user = userEvent.setup();
      const { onOpenAlignment } = renderTable({
        hits: [hit("fig|1.1.peg.1"), hit("fig|1.1.peg.2")],
      });

      await user.click(
        screen.getByRole("button", {
          name: "Alignment for q1 and fig|1.1.peg.2",
        }),
      );

      expect(onOpenAlignment).toHaveBeenCalledExactlyOnceWith("q1\tfig|1.1.peg.2");
      expect(bodyRows().map((row) => row.getAttribute("data-state"))).toEqual([
        null,
        null,
      ]);
    });

    it("asks for the real fixture's hit by its key", async () => {
      const user = userEvent.setup();
      const { onOpenAlignment } = renderTable();

      await user.click(
        screen.getByRole("button", {
          name: `Alignment for ${sampleHits[0].queryId} and ${sampleHits[0].subjectId}`,
        }),
      );

      expect(onOpenAlignment).toHaveBeenCalledExactlyOnceWith(sampleHits[0].key);
    });
  });

  describe("the columns COPY uses", () => {
    it("are the table's columns without the Alignment button, and none is named like a Data API id field", () => {
      expect(blastCopyColumns.map((column) => column.label)).toEqual([
        "Query ID",
        "Subject ID",
        "Genome",
        "Product",
        "Gene",
        "RefSeq locus tag",
        "Identity (%)",
        "Query cover (%)",
        "Subject cover (%)",
        "Alignment length",
        "Subject length",
        "Bit score",
        "E value",
      ]);
      // `blastActionRows` reads a request for only these fields as an id request, not a COPY.
      for (const column of blastCopyColumns) {
        expect(["feature_id", "genome_id"]).not.toContain(column.id);
      }
    });
  });

  describe("its saved layout", () => {
    it("hides the columns the saved layout hides and keeps the rest in order", () => {
      localStorage.setItem(
        layoutStorageKey,
        JSON.stringify({ visibility: { gene: false, refseqLocusTag: false } }),
      );

      renderTable();

      expect(headerLabels()).toEqual([
        "Query ID",
        "Subject ID",
        "Genome",
        "Product",
        "Identity (%)",
        "Query cover (%)",
        "Subject cover (%)",
        "Alignment length",
        "Subject length",
        "Bit score",
        "E value",
        "Alignment",
      ]);
    });

    it("shows the columns in the saved order", () => {
      localStorage.setItem(
        layoutStorageKey,
        JSON.stringify({
          order: [
            "bitScore",
            "queryId",
            "subjectId",
            "genomeName",
            "product",
            "gene",
            "refseqLocusTag",
            "identityPercent",
            "queryCoverPercent",
            "subjectCoverPercent",
            "alignLength",
            "subjectLength",
            "evalue",
            "alignment",
          ],
        }),
      );

      renderTable();

      expect(headerLabels().slice(0, 3)).toEqual([
        "Bit score",
        "Query ID",
        "Subject ID",
      ]);
    });

    it("saves a column dragged onto another as the new order, without the select column", () => {
      renderTable();
      const dragArea = (label: string) => {
        const area = screen.getByRole("button", { name: `Sort by ${label}` })
          .parentElement;
        if (!area) throw new Error(`No drag area for ${label}`);
        return area;
      };

      fireEvent.dragStart(dragArea("Subject ID"), {
        dataTransfer: { effectAllowed: "" },
      });
      fireEvent.drop(dragArea("Query ID"));

      expect(savedLayout()).toEqual({
        order: [
          "subjectId",
          "queryId",
          "genomeName",
          "product",
          "gene",
          "refseqLocusTag",
          "identityPercent",
          "queryCoverPercent",
          "subjectCoverPercent",
          "alignLength",
          "subjectLength",
          "bitScore",
          "evalue",
          "alignment",
        ],
      });
      expect(headerLabels().slice(0, 2)).toEqual(["Subject ID", "Query ID"]);
    });

    it("adds a resized column's width to the saved widths, keeping the others", () => {
      localStorage.setItem(
        layoutStorageKey,
        JSON.stringify({ widths: { product: 400 } }),
      );
      renderTable();

      fireEvent.keyDown(
        screen.getByRole("separator", { name: "Resize gene column" }),
        { key: "ArrowRight" },
      );

      // Gene starts at its default 90px; one arrow press adds 10.
      expect(savedLayout()).toEqual({ widths: { product: 400, gene: 100 } });
    });

    it("says no hit matches when the keyword or a filter leaves the table empty", () => {
      renderTable({ hits: [], narrowed: true });

      expect(
        screen.getByText("No hits match the keyword and filters."),
      ).toBeInTheDocument();
    });

    it("keeps the table's own empty message when nothing narrows it", () => {
      renderTable({ hits: [] });

      expect(
        screen.queryByText("No hits match the keyword and filters."),
      ).toBeNull();
      expect(screen.getByText("No results")).toBeInTheDocument();
    });
  });
});

describe("blastTableRows text sort", () => {
  const byQuery: SortingState = [{ id: "queryId", desc: false }];
  const queryIds = (rows: { queryId: string }[]) =>
    rows.map((row) => row.queryId);

  it("orders numbers inside text as numbers: fig|2.1 before fig|10.1", () => {
    const hits = ["fig|10.1", "fig|2.1", "fig|1.1"].map((queryId, index) =>
      hit(`s${String(index)}`, { queryId }),
    );

    expect(queryIds(blastTableRows(hits, new Map(), false, byQuery))).toEqual([
      "fig|1.1",
      "fig|2.1",
      "fig|10.1",
    ]);
    expect(
      queryIds(
        blastTableRows(hits, new Map(), false, [{ id: "queryId", desc: true }]),
      ),
    ).toEqual(["fig|10.1", "fig|2.1", "fig|1.1"]);
  });

  it("ignores case, so names that differ only by it keep their BLAST order in either direction", () => {
    const lowerFirst = ["a", "A", "b"].map((queryId, index) =>
      hit(`s${String(index)}`, { queryId }),
    );
    const upperFirst = ["A", "a", "b"].map((queryId, index) =>
      hit(`s${String(index)}`, { queryId }),
    );

    expect(
      queryIds(blastTableRows(lowerFirst, new Map(), false, byQuery)),
    ).toEqual(["a", "A", "b"]);
    expect(
      queryIds(blastTableRows(upperFirst, new Map(), false, byQuery)),
    ).toEqual(["A", "a", "b"]);
    expect(
      queryIds(
        blastTableRows(upperFirst, new Map(), false, [
          { id: "queryId", desc: true },
        ]),
      ),
    ).toEqual(["b", "A", "a"]);
  });

  it("builds no collator while it sorts, however many rows it compares", () => {
    const hits = Array.from({ length: 200 }, (_, index) =>
      hit(`s${String(index)}`, {
        queryId: `query ${String((index * 37) % 200)}`,
      }),
    );
    const expected = Array.from(
      { length: 200 },
      (_, index) => `query ${String(index)}`,
    );
    // `localeCompare` with options builds a collator on every call; `Intl.Collator` is the other way to build one.
    const localeCompare = vi.spyOn(String.prototype, "localeCompare");
    const collator = vi.spyOn(Intl, "Collator");
    let rows: ReturnType<typeof blastTableRows>;
    try {
      rows = blastTableRows(hits, new Map(), false, byQuery);
      expect(localeCompare).not.toHaveBeenCalled();
      expect(collator).not.toHaveBeenCalled();
    } finally {
      localeCompare.mockRestore();
      collator.mockRestore();
    }

    // Sorted, so the comparisons did happen.
    expect(queryIds(rows)).toEqual(expected);
  });
});

describe("useHitTableLayout", () => {
  it("lists every column for the Columns menu, shown and in table order, from an empty layout", () => {
    const { result } = renderHook(() => useHitTableLayout());

    expect(result.current.columns.map((column) => column.label)).toEqual([
      "Query ID",
      "Subject ID",
      "Genome",
      "Product",
      "Gene",
      "RefSeq locus tag",
      "Identity (%)",
      "Query cover (%)",
      "Subject cover (%)",
      "Alignment length",
      "Subject length",
      "Bit score",
      "E value",
      "Alignment",
    ]);
    expect(result.current.columns.every((column) => column.visible)).toBe(true);
    expect(result.current.columns.map((column) => column.defaultIndex)).toEqual(
      Array.from({ length: 14 }, (_, index) => index),
    );
    expect(result.current.visibleColumnIds).toHaveLength(14);
  });

  it("saves only what differs from the defaults when the Columns menu hides a column, under the blast-hits key", () => {
    const { result } = renderHook(() => useHitTableLayout());

    act(() => {
      result.current.setColumns({ visibility: { gene: false } });
    });

    expect(savedLayout()).toEqual({ visibility: { gene: false } });
    expect(result.current.visibleColumnIds).not.toContain("gene");
    expect(
      result.current.columns.find((column) => column.id === "gene"),
    ).toEqual(expect.objectContaining({ visible: false, defaultVisible: true }));
  });

  it("saves a new order, and drops it again when it is the default one", () => {
    const { result } = renderHook(() => useHitTableLayout());
    const defaultOrder = result.current.order;
    const moved = [defaultOrder[1], defaultOrder[0], ...defaultOrder.slice(2)];

    act(() => {
      result.current.setColumns({ order: moved });
    });
    expect(savedLayout()).toEqual({ order: moved });
    expect(result.current.visibleColumnIds.slice(0, 2)).toEqual([
      "subjectId",
      "queryId",
    ]);

    act(() => {
      result.current.setColumns({ order: [...defaultOrder] });
    });
    expect(savedLayout()).toBeNull();
    expect(result.current.order).toEqual(defaultOrder);
  });

  it("resets visibility and order but keeps the saved widths", () => {
    localStorage.setItem(
      layoutStorageKey,
      JSON.stringify({
        visibility: { gene: false },
        order: ["subjectId", "queryId"],
        widths: { product: 400 },
      }),
    );
    const { result } = renderHook(() => useHitTableLayout());
    expect(result.current.visibility.gene).toBe(false);

    act(() => {
      result.current.resetColumns();
    });

    expect(savedLayout()).toEqual({ widths: { product: 400 } });
    expect(result.current.visibility.gene).toBe(true);
    expect(result.current.order[0]).toBe("queryId");
  });

  it("is shared by every table on the blast-hits key: a change in one shows in another", () => {
    const first = renderHook(() => useHitTableLayout());
    const second = renderHook(() => useHitTableLayout());

    act(() => {
      first.result.current.setColumns({ visibility: { product: false } });
    });

    expect(second.result.current.visibility.product).toBe(false);
  });
});
