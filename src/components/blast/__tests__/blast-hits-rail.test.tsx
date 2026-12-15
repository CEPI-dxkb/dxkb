import type { ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import { AuthBoundary } from "@/lib/auth/provider";
import type { BlastHitDetail } from "@/lib/blast/hit-details";
import { selectedFeatureIds } from "@/lib/blast/hit-selection";
import { hitTableText } from "@/lib/blast/parse-blast-output";
import type { BlastHit, BlastHsp } from "@/lib/blast/types";
import type { DownloadRequest } from "@/lib/data-api/downloads";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";
import {
  blastCopyColumns,
  blastTableRows,
  type BlastTableRow,
} from "../blast-hits-table";
import { BlastHitsRail } from "../blast-hits-rail";

const downloadUrl = "*/api/data/genome_feature/download";

/** Every table column, in table order: the Download tile's "Visible columns" with nothing hidden. */
const allColumnIds = [...blastCopyColumns.map((column) => column.id), "alignment"];

const allVisible: Record<string, boolean> = Object.fromEntries(
  allColumnIds.map((id) => [id, true]),
);

function row(subjectId: string, overrides: Partial<BlastTableRow> = {}): BlastTableRow {
  const isFeatureId = subjectId.startsWith("fig|");
  const queryId = overrides.queryId ?? "q1";
  return {
    key: `${queryId}\t${subjectId}`,
    queryId,
    subjectId,
    isFeatureId,
    featureId: isFeatureId ? `F-${subjectId.replace("fig|", "")}` : null,
    genomeId: isFeatureId
      ? subjectId.replace("fig|", "").split(".").slice(0, 2).join(".")
      : null,
    genomeName: null,
    product: "DNA polymerase III subunit beta",
    gene: null,
    refseqLocusTag: null,
    alignLength: 100,
    subjectLength: 366,
    identityPercent: 98.75,
    queryCoverPercent: 100,
    subjectCoverPercent: 97.5,
    bitScore: 1297.72,
    evalue: 1e-30,
    isPending: false,
    ...overrides,
  };
}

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
    hitFrom: 11,
    hitTo: 110,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAKQR",
    midline: "MKTAYIAKQR",
    ...overrides,
  };
}

/** A parsed hit, with the lookup's names as `applyHitDetails` leaves them on it. */
function hit(subjectId: string, overrides: Partial<BlastHit> = {}): BlastHit {
  const queryId = overrides.queryId ?? "q1";
  const isFeatureId = subjectId.startsWith("fig|");
  return {
    key: `${queryId}\t${subjectId}`,
    queryId,
    subjectId,
    queryLength: 100,
    subjectLength: 366,
    identityPercent: 90,
    queryCoverPercent: 100,
    subjectCoverPercent: 97.5,
    bitScore: 100,
    evalue: 1e-20,
    taxonId: null,
    genomeId: isFeatureId
      ? subjectId.replace("fig|", "").split(".").slice(0, 2).join(".")
      : null,
    product: isFeatureId ? `Product of ${subjectId}` : null,
    genomeName: isFeatureId ? `Genome of ${subjectId}` : null,
    isFeatureId,
    hsps: [hsp()],
    ...overrides,
  };
}

function detailsOf(hits: readonly BlastHit[]): Map<string, BlastHitDetail> {
  return new Map(
    hits
      .filter((entry) => entry.isFeatureId)
      .map((entry) => [
        entry.subjectId,
        {
          featureId: `F-${entry.subjectId.replace("fig|", "")}`,
          genomeId: entry.genomeId,
          genomeName: entry.genomeName,
          product: entry.product,
          gene: `gene-${entry.subjectId.replace("fig|", "")}`,
          refseqLocusTag: `RS-${entry.subjectId.replace("fig|", "")}`,
        },
      ]),
  );
}

function renderRail({
  selectedRows,
  shownRows = selectedRows,
  hits = [],
  details = new Map(),
  visibleColumnIds = allColumnIds,
  columnVisibility = allVisible,
  detailsLoading = false,
  lookupPending = false,
  lookupFailed = false,
  featureIds = selectedFeatureIds(selectedRows),
  onError = vi.fn(),
}: {
  selectedRows: BlastTableRow[];
  shownRows?: BlastTableRow[];
  hits?: BlastHit[];
  details?: Map<string, BlastHitDetail>;
  visibleColumnIds?: readonly string[];
  columnVisibility?: Record<string, boolean>;
  detailsLoading?: boolean;
  lookupPending?: boolean;
  lookupFailed?: boolean;
  featureIds?: string[];
  onError?: (message: string | null) => void;
}) {
  const Queries = createQueryClientWrapper();
  const rail = (loading: boolean) => (
    <BlastHitsRail
      selectedRows={selectedRows}
      shownRows={shownRows}
      hitByKey={new Map(hits.map((entry) => [entry.key, entry]))}
      details={details}
      visibleColumnIds={visibleColumnIds}
      columnVisibility={columnVisibility}
      featureIds={featureIds}
      detailsLoading={loading}
      lookupPending={lookupPending}
      lookupFailed={lookupFailed}
      outputFile="b1"
      onError={onError}
    />
  );
  const { rerender } = render(rail(detailsLoading), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AuthBoundary user={testAuthUser}>
        <Queries>{children}</Queries>
      </AuthBoundary>
    ),
  });
  return {
    onError,
    finishLoading: () => {
      rerender(rail(false));
    },
  };
}

/** The hits as the table hands them to the rail: rows in table order (BLAST order here), plus the hits by key. */
function tableOf(hits: BlastHit[]) {
  const details = detailsOf(hits);
  return { hits, details, rows: blastTableRows(hits, details, false, []) };
}

/**
 * `count` hits on distinct BV-BRC features, as parsed hits and as table rows (one key each): enough that the Download
 * tile's "All" passes the 10,000-row selection cap, as a search over several queries does.
 */
function manyHits(count: number) {
  const hits = Array.from({ length: count }, (_, index) =>
    hit(`fig|1.1.peg.${String(index + 1)}`),
  );
  return { hits, rows: hits.map((entry) => row(entry.subjectId)) };
}

function stubFileSave() {
  const createObjectUrl = vi.fn<(blob: Blob) => string>(() => "blob:blast");
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: createObjectUrl,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  return {
    createObjectUrl,
    /** The saved file's text and name. */
    saved: async (index = 0) => ({
      text: await createObjectUrl.mock.calls[index][0].text(),
      name: (click.mock.contexts[index] as HTMLAnchorElement).download,
    }),
  };
}

/** Answers the shared collection download (the FASTA files); returns the requests received. */
function serveFeatureDownload() {
  const bodies: DownloadRequest[] = [];
  server.use(
    http.post(downloadUrl, async ({ request }) => {
      bodies.push((await request.json()) as DownloadRequest);
      return new HttpResponse(">F-1.1.peg.1\nATG\n", {
        headers: { "Content-Type": "text/plain" },
      });
    }),
  );
  return bodies;
}

async function openDownload(user: ReturnType<typeof userEvent.setup>) {
  // The trigger's name starts with its spinner's while a format is held.
  await user.click(screen.getByRole("button", { name: /Download/ }));
  return within(screen.getByRole("dialog", { name: "Download BLAST hits" }));
}

const clipboardBefore = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  vi.restoreAllMocks();
  // A test that stubs the clipboard must not leave its stub to the next one.
  if (clipboardBefore) {
    Object.defineProperty(navigator, "clipboard", clipboardBefore);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

describe("BlastHitsRail", () => {
  it("points at the lookup's alert when the lookup failed and no selected hit has a feature id", async () => {
    const user = userEvent.setup();
    renderRail({
      selectedRows: [row("fig|1.1.peg.1", { featureId: null })],
      lookupFailed: true,
    });

    expect(screen.getByRole("button", { name: /^services$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /group$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^features$/i })).toHaveAttribute("aria-disabled", "true");
    const tile = screen.getByRole("button", { name: /^services$/i });
    await user.hover(tile);
    expect(tile).toHaveAccessibleDescription("Feature details could not be loaded; see the message above.");
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("Feature details could not be loaded; see the message above.");
    });
  });

  it("blocks the id actions for a selection the failed lookup resolved only in part, pointing at its alert", async () => {
    const user = userEvent.setup();
    // One chunk answered (peg.1 has its feature id), the other failed (peg.2 has none).
    renderRail({
      selectedRows: [
        row("fig|1.1.peg.1"),
        row("fig|1.1.peg.2", { featureId: null }),
      ],
      lookupFailed: true,
    });

    expect(screen.getByRole("button", { name: /^services$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /group$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^features$/i })).toHaveAttribute("aria-disabled", "true");
    const tile = screen.getByRole("button", { name: /^features$/i });
    await user.hover(tile);
    expect(tile).toHaveAccessibleDescription("Feature details could not be loaded; see the message above.");
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("Feature details could not be loaded; see the message above.");
    });
  });

  it("enables the id actions once every selected hit is resolved, though a chunk for unselected hits failed", () => {
    renderRail({
      selectedRows: [row("fig|1.1.peg.1"), row("fig|1.1.peg.3")],
      lookupFailed: true,
    });

    expect(screen.getByRole("button", { name: /^services$/i })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /group$/i })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^features$/i })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("refuses to open FEATURES for more features than a list link takes, naming the limit", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open");
    const selectedRows = Array.from({ length: 501 }, (_, index) =>
      row(`fig|1.1.peg.${String(index + 1)}`),
    );
    const { onError } = renderRail({ selectedRows });

    await user.click(screen.getByRole("button", { name: /^features$/i }));

    expect(onError).toHaveBeenLastCalledWith(
      "This selection resolves to 501 feature IDs; Features supports at most 500. Narrow the selection or create a Feature Group.",
    );
    expect(open).not.toHaveBeenCalled();
  });

  it("opens FEATURES as a features list link for exactly 500 features, the most a list link takes", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    const ids = Array.from({ length: 500 }, (_, index) => `F${String(index + 1)}`);
    const { onError } = renderRail({
      selectedRows: ids.map((id, index) =>
        row(`fig|1.1.peg.${String(index + 1)}`, { featureId: id }),
      ),
    });

    await user.click(screen.getByRole("button", { name: /^features$/i }));

    expect(open).toHaveBeenCalledExactlyOnceWith(
      `/feature?rql=in(feature_id,(${ids.join(",")}))`,
      "_blank",
    );
    // The press clears an earlier action's error, and nothing new is reported.
    expect(onError).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("says no features are associated when the selected hits carry no feature id after all", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open");
    // The rail was handed a feature id the rows no longer carry, so FEATURES is enabled but finds none.
    const { onError } = renderRail({
      selectedRows: [row("fig|1.1.peg.1", { featureId: null })],
      featureIds: ["F-1.1.peg.1"],
    });

    await user.click(screen.getByRole("button", { name: /^features$/i }));

    expect(onError).toHaveBeenLastCalledWith(
      "No features are associated with this selection.",
    );
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    {
      action: /^feature$/i,
      selected: row("fig|1.1.peg.1"),
      href: "/feature/F-1.1.peg.1",
    },
    {
      // The feature page resolves a `fig|` id until the lookup has found the feature_id.
      action: /^feature$/i,
      selected: row("fig|1.1.peg.1", { featureId: null }),
      href: "/feature/fig%7C1.1.peg.1",
    },
    {
      action: /^genome$/i,
      selected: row("fig|1.1.peg.1", { genomeId: "9.9" }),
      href: "/genome/9.9",
    },
  ])("opens $href in a new tab for one selected hit", async ({ action, selected, href }) => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    const { onError } = renderRail({ selectedRows: [selected] });

    await user.click(screen.getByRole("button", { name: action }));

    expect(open).toHaveBeenCalledExactlyOnceWith(href, "_blank");
    expect(onError).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("says when a blocked pop-up kept a page from opening", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "open").mockReturnValue(null);
    const { onError } = renderRail({ selectedRows: [row("fig|1.1.peg.1")] });

    await user.click(screen.getByRole("button", { name: /^genome$/i }));

    expect(onError).toHaveBeenLastCalledWith(
      "Allow pop-ups to open the selected Genome.",
    );
  });

  it("disables FEATURE and GENOME for a hit on a custom database, which names no BV-BRC page", async () => {
    const user = userEvent.setup();
    renderRail({ selectedRows: [row("WP_000001.1")] });

    expect(screen.getByRole("button", { name: /^feature$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^genome$/i })).toHaveAttribute("aria-disabled", "true");
    const tile = screen.getByRole("button", { name: /^genome$/i });
    await user.hover(tile);
    expect(tile).toHaveAccessibleDescription("This subject is not a BV-BRC feature");
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("This subject is not a BV-BRC feature");
    });
  });

  it("copies the selected hit rows under the table's column names, without the Alignment button column, with the new columns' values", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.resolve(),
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderRail({
      selectedRows: [
        row("fig|1.1.peg.1", {
          queryId: "q1",
          gene: "dnaN",
          refseqLocusTag: "b3701",
          alignLength: 120,
          subjectLength: 366,
        }),
        row("fig|1.1.peg.1", { queryId: "q2" }),
      ],
    });

    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    await user.click(
      await screen.findByRole("button", { name: "All Columns (with headers)" }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    const [header, ...lines] = writeText.mock.calls[0][0].split("\n");
    expect(header.split("\t")).toEqual([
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
    // Each hit is its own result, so one subject under two queries is two rows.
    expect(lines.map((line) => line.split("\t").slice(0, 2))).toEqual([
      ["q1", "fig|1.1.peg.1"],
      ["q2", "fig|1.1.peg.1"],
    ]);
    // The first row's four new cells; the second row has none known.
    const cellsOf = (line: string) =>
      Object.fromEntries(
        header.split("\t").map((name, index) => [name, line.split("\t")[index]]),
      );
    expect(cellsOf(lines[0])).toEqual(
      expect.objectContaining({
        Gene: "dnaN",
        "RefSeq locus tag": "b3701",
        "Alignment length": "120",
        "Subject length": "366",
      }),
    );
    expect(cellsOf(lines[1])).toEqual(
      expect.objectContaining({ Gene: "", "RefSeq locus tag": "" }),
    );
  });

  it("holds COPY back while a selected hit's names are still loading, as the hit table download waits, and says why", async () => {
    const user = userEvent.setup();
    renderRail({
      selectedRows: [row("fig|1.1.peg.1", { featureId: null, isPending: true })],
      lookupPending: true,
    });

    const copy = screen.getByRole("button", { name: /^copy$/i });
    expect(copy).toHaveAttribute("aria-disabled", "true");
    const tile = copy;
    await user.hover(tile);
    expect(tile).toHaveAccessibleDescription("Loading feature details…");
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("Loading feature details…");
    });
  });

  it("offers COPY once the lookup is over, even when it failed and the id actions are blocked", () => {
    renderRail({
      selectedRows: [row("fig|1.1.peg.1", { featureId: null })],
      lookupPending: false,
      lookupFailed: true,
    });

    expect(screen.getByRole("button", { name: /^services$/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: /^copy$/i })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("copies only the columns the table shows, from COPY's Selected Columns", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn<(text: string) => Promise<void>>(() =>
      Promise.resolve(),
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderRail({
      selectedRows: [row("fig|1.1.peg.1", { gene: "dnaN" })],
      columnVisibility: { ...allVisible, gene: false, product: false },
    });

    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    await user.click(
      screen.getByRole("button", { name: "Selected Columns (with headers)" }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    const [header] = writeText.mock.calls[0][0].split("\n");
    expect(header.split("\t")).not.toContain("Gene");
    expect(header.split("\t")).not.toContain("Product");
    expect(header.split("\t")).toContain("Query ID");
  });

  describe("the Download tile", () => {
    // Two queries found peg.1, and contig_7 is a custom-database subject with no BV-BRC feature.
    const table = tableOf([
      hit("fig|1.1.peg.1", { queryId: "q1" }),
      hit("fig|1.1.peg.1", { queryId: "q2" }),
      hit("fig|1.1.peg.2", { queryId: "q2" }),
      hit("contig_7", { queryId: "q2" }),
    ]);

    function renderTile(
      options: {
        selected?: BlastTableRow[];
        shown?: BlastTableRow[];
        visibleColumnIds?: readonly string[];
        detailsLoading?: boolean;
      } = {},
    ) {
      return renderRail({
        selectedRows: options.selected ?? [],
        shownRows: options.shown ?? table.rows,
        hits: table.hits,
        details: table.details,
        visibleColumnIds: options.visibleColumnIds,
        detailsLoading: options.detailsLoading,
      });
    }

    it("is one tile over the hits: Selected counts the selected hits and All every hit the table shows", async () => {
      const user = userEvent.setup();
      renderTile({ selected: table.rows.slice(0, 2) });

      expect(screen.getAllByRole("button", { name: /^Download/ })).toHaveLength(1);
      expect(screen.getByRole("button", { name: /^Download/ })).toHaveAccessibleName(
        "Download (2 selected)",
      );
      const tile = await openDownload(user);
      expect(tile.getByRole("radio", { name: /^Selected/ })).toBeChecked();
      expect(tile.getByRole("radio", { name: /^Selected/ }).closest("label")).toHaveTextContent("Selected2");
      expect(tile.getByRole("radio", { name: /^All/ }).closest("label")).toHaveTextContent("All4");
      // The hit table as Text and CSV, then the subject features' sequences; Excel is the data service's, not a hit file.
      expect(
        tile
          .getAllByRole("button")
          .map((button) => button.textContent.replace(/^(TXT|CSV|FNA|FAA)/, ""))
          .filter((text) => text !== ""),
      ).toEqual(["Text", "CSV", "DNA FASTA", "Protein FASTA"]);
    });

    it("offers only All, every shown hit, while nothing is selected", async () => {
      const user = userEvent.setup();
      // The keyword and filters keep two of the four hits.
      renderTile({ shown: table.rows.slice(2) });

      const tile = await openDownload(user);
      // Base UI draws the radio as a span, which marks itself disabled with `data-disabled`.
      expect(tile.getByRole("radio", { name: /^Selected/ })).toHaveAttribute(
        "data-disabled",
      );
      expect(tile.getByRole("radio", { name: /^All/ })).toBeChecked();
      expect(tile.getByRole("radio", { name: /^All/ }).closest("label")).toHaveTextContent("All2");
    });

    it("writes the selected hits as a Text file in the browser, with the lookup's names, under the job's file name", async () => {
      const user = userEvent.setup();
      const bodies = serveFeatureDownload();
      const files = stubFileSave();
      renderTile({ selected: [table.rows[2], table.rows[0]] });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /Text/ }));

      const { text, name } = await files.saved();
      expect(name).toBe("b1-blast-hits-selected.txt");
      // In table order, with every column.
      expect(text).toBe(
        hitTableText([table.hits[0], table.hits[2]], table.details, "tsv"),
      );
      expect(text.split("\n")[1].split("\t")).toEqual([
        "q1",
        "fig|1.1.peg.1",
        "Genome of fig|1.1.peg.1",
        "1.1",
        "RS-1.1.peg.1",
        "gene-1.1.peg.1",
        "Product of fig|1.1.peg.1",
        "366",
        "100",
        "90",
        "100",
        "97.5",
        "100",
        "1.00e-20",
        "11",
        "110",
      ]);
      expect(bodies).toHaveLength(0);
    });

    it("writes every shown hit as CSV from All, one row per hit even when two queries found one subject", async () => {
      const user = userEvent.setup();
      const files = stubFileSave();
      renderTile({ selected: [table.rows[0]] });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("radio", { name: /^All/ }));
      await user.click(tile.getByRole("button", { name: /CSV/ }));

      const { text, name } = await files.saved();
      expect(name).toBe("b1-blast-hits.csv");
      expect(text).toBe(hitTableText(table.hits, table.details, "csv"));
      expect(text.trimEnd().split("\n")).toHaveLength(1 + table.hits.length);
    });

    it("writes only the file columns the visible table columns stand for when Visible columns is on", async () => {
      const user = userEvent.setup();
      const files = stubFileSave();
      renderTile({
        selected: [table.rows[0]],
        visibleColumnIds: ["genomeName", "queryId", "alignment"],
      });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("switch", { name: "Visible columns" }));
      await user.click(tile.getByRole("button", { name: /Text/ }));

      const [header, first] = (await files.saved()).text.split("\n");
      // Genome stands for its name and id, Alignment for the subject coordinates; file order, not table order.
      expect(header.split("\t")).toEqual([
        "Query ID",
        "Genome name",
        "Genome ID",
        "Hit from",
        "Hit to",
      ]);
      expect(first.split("\t")).toEqual([
        "q1",
        "Genome of fig|1.1.peg.1",
        "1.1",
        "11",
        "110",
      ]);
    });

    it("fetches the selected hits' subject features as DNA FASTA through the shared collection download, each feature once", async () => {
      const user = userEvent.setup();
      stubFileSave();
      const bodies = serveFeatureDownload();
      renderTile({ selected: table.rows });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /DNA FASTA/ }));

      await waitFor(() => {
        expect(bodies).toHaveLength(1);
      });
      expect(bodies[0]).toEqual(
        expect.objectContaining({
          format: "dna-fasta",
          scope: { kind: "selected", ids: ["F-1.1.peg.1", "F-1.1.peg.2"] },
          total: 2,
          fileNameBase: "b1-blast-hits-selected",
        }),
      );
    });

    it("fetches every shown hit's features as Protein FASTA from All", async () => {
      const user = userEvent.setup();
      stubFileSave();
      const bodies = serveFeatureDownload();
      renderTile({ shown: table.rows.slice(1) });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /Protein FASTA/ }));

      await waitFor(() => {
        expect(bodies).toHaveLength(1);
      });
      expect(bodies[0]).toEqual(
        expect.objectContaining({
          format: "protein-fasta",
          scope: { kind: "selected", ids: ["F-1.1.peg.1", "F-1.1.peg.2"] },
          total: 2,
          fileNameBase: "b1-blast-hits",
        }),
      );
    });

    it("says there are no sequences when no requested hit has a BV-BRC feature, and asks the data service for none", async () => {
      const user = userEvent.setup();
      const error = vi.spyOn(toast, "error").mockImplementation(() => "");
      const bodies = serveFeatureDownload();
      renderTile({ selected: [table.rows[3]] });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /DNA FASTA/ }));

      expect(error).toHaveBeenCalledWith(
        "None of these hits has a BV-BRC feature as its subject, so there are no sequences to download.",
      );
      await waitFor(() => {
        expect(bodies).toHaveLength(0);
      });
    });

    it("names the failed lookup, not the subjects, when a sequence download finds no feature id because the lookup never answered", async () => {
      const user = userEvent.setup();
      const error = vi.spyOn(toast, "error").mockImplementation(() => "");
      const bodies = serveFeatureDownload();
      // The lookup failed: the `fig|` hit has a BV-BRC subject but no feature id.
      renderRail({
        selectedRows: [row("fig|1.1.peg.1", { featureId: null })],
        lookupFailed: true,
      });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /DNA FASTA/ }));

      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(
        "The hits' feature details could not be loaded, so their sequences cannot be downloaded yet. Retry the lookup from the alert above the table.",
      );
      await waitFor(() => {
        expect(bodies).toHaveLength(0);
      });
    });

    it("downloads no sequences for hits the failed lookup resolved only in part, rather than a file of the resolved ones alone", async () => {
      const user = userEvent.setup();
      const error = vi.spyOn(toast, "error").mockImplementation(() => "");
      const bodies = serveFeatureDownload();
      renderRail({
        selectedRows: [
          row("fig|1.1.peg.1"),
          row("fig|1.1.peg.2", { featureId: null }),
        ],
        lookupFailed: true,
      });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /DNA FASTA/ }));

      expect(error).toHaveBeenCalledWith(
        "The hits' feature details could not be loaded, so their sequences cannot be downloaded yet. Retry the lookup from the alert above the table.",
      );
      await waitFor(() => {
        expect(bodies).toHaveLength(0);
      });
    });

    it("keeps the no-BV-BRC-feature message for subjects that are not features, even while the lookup is failed", async () => {
      const user = userEvent.setup();
      const error = vi.spyOn(toast, "error").mockImplementation(() => "");
      renderRail({
        selectedRows: [row("contig_7")],
        lookupFailed: true,
      });

      const tile = await openDownload(user);
      await user.click(tile.getByRole("button", { name: /Protein FASTA/ }));

      expect(error).toHaveBeenCalledWith(
        "None of these hits has a BV-BRC feature as its subject, so there are no sequences to download.",
      );
    });

    describe("with more hits than a selection can hold", () => {
      const many = manyHits(12_000);
      const cappedSelection = "Selections: 10,000 rows at most";
      const cappedSequences = "Sequences: 10,000 rows at most";

      it("lets All write every shown hit as Text and as CSV: the 10,000-row cap is for a selection, and the file is written here, never fetched", async () => {
        const user = userEvent.setup();
        const bodies = serveFeatureDownload();
        const files = stubFileSave();
        renderRail({ selectedRows: [], shownRows: many.rows, hits: many.hits });

        const tile = await openDownload(user);
        expect(
          tile.getByRole("radio", { name: /^All/ }).closest("label"),
        ).toHaveTextContent("All12K");
        for (const name of [/Text/, /CSV/]) {
          expect(tile.getByRole("button", { name })).toBeEnabled();
          expect(tile.getByRole("button", { name })).not.toHaveTextContent(
            "rows at most",
          );
        }

        await user.click(tile.getByRole("button", { name: /Text/ }));
        await user.click(tile.getByRole("button", { name: /CSV/ }));

        const text = await files.saved(0);
        const csv = await files.saved(1);
        expect(text.name).toBe("b1-blast-hits.txt");
        expect(csv.name).toBe("b1-blast-hits.csv");
        for (const [file, separator] of [
          [text.text, "\t"],
          [csv.text, ","],
        ] as const) {
          // The header, then one row per hit, in table order.
          const lines = file.trimEnd().split("\n");
          expect(lines).toHaveLength(1 + 12_000);
          // A CSV cell holding `|` is quoted.
          const subjectOf = (line: string) =>
            line.split(separator)[1].replaceAll('"', "");
          expect(subjectOf(lines[1])).toBe("fig|1.1.peg.1");
          expect(subjectOf(lines[12_000])).toBe("fig|1.1.peg.12000");
        }
        expect(bodies).toHaveLength(0);
      });

      it("still limits Selected to 10,000 rows, and only Selected: switching to All lifts it for the table files", async () => {
        const user = userEvent.setup();
        stubFileSave();
        renderRail({
          selectedRows: many.rows.slice(0, 10_001),
          shownRows: many.rows,
          hits: many.hits,
        });

        const tile = await openDownload(user);
        expect(tile.getByRole("radio", { name: /^Selected/ })).toBeChecked();
        for (const name of [/Text/, /CSV/, /DNA FASTA/, /Protein FASTA/]) {
          expect(tile.getByRole("button", { name })).toBeDisabled();
          expect(tile.getByRole("button", { name })).toHaveTextContent(
            cappedSelection,
          );
        }

        await user.click(tile.getByRole("radio", { name: /^All/ }));

        for (const name of [/Text/, /CSV/]) {
          expect(tile.getByRole("button", { name })).toBeEnabled();
          expect(tile.getByRole("button", { name })).not.toHaveTextContent(
            cappedSelection,
          );
        }
      });

      it("caps the FASTA formats of All at 10,000 rows and says so, as a sequence file is read from the data service", async () => {
        const user = userEvent.setup();
        renderRail({ selectedRows: [], shownRows: many.rows, hits: many.hits });

        const tile = await openDownload(user);

        for (const name of [/DNA FASTA/, /Protein FASTA/]) {
          expect(tile.getByRole("button", { name })).toBeDisabled();
          expect(tile.getByRole("button", { name })).toHaveTextContent(
            cappedSequences,
          );
        }
        // Not the selection's message: All is not a selection.
        expect(tile.queryByText(cappedSelection)).not.toBeInTheDocument();
      });

      it("allows the FASTA formats of All up to exactly 10,000 shown hits", async () => {
        const user = userEvent.setup();
        const atTheCap = manyHits(10_000);
        renderRail({
          selectedRows: [],
          shownRows: atTheCap.rows,
          hits: atTheCap.hits,
        });

        const tile = await openDownload(user);

        for (const name of [/DNA FASTA/, /Protein FASTA/]) {
          expect(tile.getByRole("button", { name })).toBeEnabled();
        }
      });
    });

    it("holds every format while the names load, so a file never has them blank", async () => {
      const user = userEvent.setup();
      const { finishLoading } = renderTile({
        selected: [table.rows[0]],
        detailsLoading: true,
      });

      const tile = await openDownload(user);
      for (const name of [/Text/, /CSV/, /DNA FASTA/, /Protein FASTA/]) {
        expect(tile.getByRole("button", { name })).toBeDisabled();
      }

      finishLoading();

      for (const name of [/Text/, /CSV/, /DNA FASTA/, /Protein FASTA/]) {
        expect(tile.getByRole("button", { name })).toBeEnabled();
      }
    });
  });
});
