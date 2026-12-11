import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { notReady } from "@/components/search/search-action-policy";
import { AuthBoundary } from "@/lib/auth/provider";
import { applyHitDetails, type BlastHitDetail } from "@/lib/blast/hit-details";
import { formatAlignment } from "@/lib/blast/parse-blast-output";
import type { BlastHit, BlastHsp } from "@/lib/blast/types";
import type { DownloadRequest } from "@/lib/data-api/downloads";
import { featuresHrefFromIds } from "@/lib/views/hrefs";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { BlastHitsWorkspace } from "../blast-hits-workspace";

// The workspace's resizable panels need a ResizeObserver and element sizes, which jsdom lacks.
stubResizableGeometry();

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

// The chooser's own tests cover its contents; here only the ids it is handed matter.
vi.mock("@/components/views/selection-service-chooser", () => ({
  SelectionServiceChooser: ({
    open,
    ids,
  }: {
    open: boolean;
    ids: readonly string[];
  }) =>
    open ? (
      <div role="dialog" aria-label="Services chooser">
        {ids.join(",")}
      </div>
    ) : null,
}));


const memberUrl = "/api/data/genome_feature";
const downloadUrl = "*/api/data/genome_feature/download";

beforeEach(() => {
  // The hit table's column layout is saved per browser; every test starts from the defaults.
  localStorage.clear();
  // DataTable measures column text on a canvas, which jsdom does not implement.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  // A single selected fig| hit reads its feature for the detail panel.
  server.use(
    http.get(memberUrl, () =>
      HttpResponse.json({ row: { patric_id: "fig|1.1.peg.1" } }),
    ),
  );
});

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

function hit(
  subjectId: string,
  overrides: Partial<BlastHit> = {},
): BlastHit {
  const queryId = overrides.queryId ?? "q1";
  const isFeatureId = subjectId.startsWith("fig|");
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
    genomeId: isFeatureId
      ? subjectId.replace("fig|", "").split(".").slice(0, 2).join(".")
      : null,
    product: null,
    genomeName: null,
    isFeatureId,
    hsps: [hsp()],
    ...overrides,
  };
}

/** The lookup's answer for a `fig|` subject: its feature id is `F-` plus the subject's peg. */
function detailFor(subjectId: string): BlastHitDetail {
  return {
    featureId: `F-${subjectId.replace("fig|", "")}`,
    genomeId: subjectId.replace("fig|", "").split(".").slice(0, 2).join("."),
    genomeName: `Genome of ${subjectId}`,
    product: `Product of ${subjectId}`,
    gene: null,
    refseqLocusTag: null,
  };
}

function detailsFor(hits: BlastHit[]): Map<string, BlastHitDetail> {
  return new Map(
    hits
      .filter((entry) => entry.isFeatureId)
      .map((entry) => [entry.subjectId, detailFor(entry.subjectId)]),
  );
}

interface WorkspaceProps {
  hits: BlastHit[];
  details?: Map<string, BlastHitDetail>;
  detailsLoading?: boolean;
  detailsError?: Error | null;
  alerts?: ReactNode;
}

function workspaceElement({
  hits,
  details = detailsFor(hits),
  detailsLoading = false,
  detailsError = null,
  alerts,
}: WorkspaceProps) {
  return (
    <BlastHitsWorkspace
      hits={applyHitDetails(hits, details)}
      details={details}
      detailsLoading={detailsLoading}
      detailsError={detailsError}
      outputFile="b1"
      alerts={alerts}
    />
  );
}

function renderWorkspace(props: WorkspaceProps) {
  const Queries = createQueryClientWrapper();
  return render(workspaceElement(props), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AuthBoundary user={testAuthUser}>
        <Queries>{children}</Queries>
      </AuthBoundary>
    ),
  });
}

/** The body rows of the hit table, header row left out. */
function bodyRows(): HTMLElement[] {
  return within(screen.getByRole("region", { name: "BLAST hits" }))
    .getAllByRole("row")
    .slice(1);
}

function rowOf(subjectId: string, queryId = "q1"): HTMLElement {
  const row = bodyRows().find(
    (candidate) =>
      within(candidate).queryByText(subjectId) !== null &&
      within(candidate).queryByText(queryId) !== null,
  );
  if (!row) throw new Error(`No row for ${queryId} and ${subjectId}`);
  return row;
}

async function tick(
  user: ReturnType<typeof userEvent.setup>,
  subjectId: string,
  queryId = "q1",
) {
  await user.click(within(rowOf(subjectId, queryId)).getByRole("checkbox"));
}

/** The action rail beside the table: the panel toggle above the "Actions" tiles. */
function rail() {
  const tiles = screen.getByRole("group", { name: "Actions" });
  return within(tiles.closest("[data-slot='action-rail']") as HTMLElement);
}

/** Each rail button's text; the icon-only panel toggle by its name. */
function railLabels(): string[] {
  return rail()
    .getAllByRole("button")
    .map((button) => button.textContent || (button.getAttribute("aria-label") ?? ""));
}

function stubWindowOpen() {
  const opened = { opener: {} as unknown };
  return vi.spyOn(window, "open").mockReturnValue(opened as Window);
}

function stubFileSave() {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(() => "blob:blast"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  return vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
}

afterEach(() => {
  vi.restoreAllMocks();
});

const twoFeatures = [hit("fig|1.1.peg.1"), hit("fig|1.1.peg.2")];

describe("BlastHitsWorkspace", () => {
  describe("the action rail", () => {
    it("lists every selection action blocked, beside the panel toggle and the Download tile, while nothing is selected", () => {
      renderWorkspace({ hits: twoFeatures });

      expect(railLabels().slice(0, 2)).toEqual([
        "Show details panel",
        "Download",
      ]);
      for (const name of [/^copy$/i, /^services$/i, /^group$/i]) {
        const tile = rail().getByRole("button", { name });
        expect(tile).toHaveAttribute("aria-disabled", "true");
        expect(tile).toHaveAccessibleDescription("Select rows first");
      }
      expect(rail().getByRole("button", { name: /^download/i })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    it("offers COPY, SERVICES, FEATURES and GROUP for two hits, FASTA and ID MAP as coming soon, and nothing legacy dropped", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: twoFeatures });

      await tick(user, "fig|1.1.peg.1");
      await tick(user, "fig|1.1.peg.2");

      expect(railLabels()).toEqual([
        "Hide details panel",
        "Download (2 selected)2",
        "Copy",
        "Services",
        "FFeature",
        "FFeatures",
        "GGenome",
        "FASTA",
        "ID map",
        "Group",
      ]);
      // The single-row actions stay listed, blocked for two hits.
      for (const name of [/^feature$/i, /^genome$/i]) {
        expect(rail().getByRole("button", { name })).toHaveAttribute(
          "aria-disabled",
          "true",
        );
      }
      for (const name of [/^copy$/i, /^services$/i, /^features$/i, /^group$/i]) {
        expect(rail().getByRole("button", { name })).not.toHaveAttribute("aria-disabled", "true");
      }
      expect(rail().getByRole("button", { name: /^fasta$/i })).toHaveAttribute("aria-disabled", "true");
      expect(rail().getByRole("button", { name: /^id map$/i })).toHaveAttribute("aria-disabled", "true");
      expect(rail().queryByRole("button", { name: /subsystems/i })).toBeNull();
      expect(rail().queryByRole("button", { name: /pathways/i })).toBeNull();
      expect(rail().queryByRole("button", { name: /save/i })).toBeNull();

      const tile = rail().getByRole("button", { name: /^id map$/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription(notReady);
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent(notReady);
      });
    });

    it("says why FEATURES did not open when the list would be too long for a link, with the real message", async () => {
      const user = userEvent.setup();
      const open = stubWindowOpen();
      const hits = Array.from({ length: 200 }, (_, index) =>
        hit(`fig|1.1.peg.${String(index + 1)}`),
      );
      // 200 ids of about 60 characters each run past the 8,000-character link limit.
      const details = new Map(
        hits.map((entry) => [
          entry.subjectId,
          {
            ...detailFor(entry.subjectId),
            featureId: `${"X".repeat(55)}.${entry.subjectId.replace("fig|", "")}`,
          },
        ]),
      );
      renderWorkspace({ hits, details });

      await user.click(
        screen.getByRole("checkbox", { name: "Select all rows on this page" }),
      );
      await user.click(rail().getByRole("button", { name: /^features$/i }));

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Could not complete action");
      expect(alert).toHaveTextContent(
        "This selection contains too many feature IDs to open safely. Narrow the selection or create a Feature Group.",
      );
      expect(open).not.toHaveBeenCalled();
    });

    it("counts one subject found by two queries as one feature for Services and the FASTA download, and as two hits for the Download tile", async () => {
      const user = userEvent.setup();
      stubFileSave();
      const bodies: DownloadRequest[] = [];
      server.use(
        http.post(downloadUrl, async ({ request }) => {
          bodies.push((await request.json()) as DownloadRequest);
          return new HttpResponse("feature_id\nF-1.1.peg.1\n", {
            headers: { "Content-Type": "text/csv" },
          });
        }),
      );
      renderWorkspace({
        hits: [
          hit("fig|1.1.peg.1", { queryId: "q1" }),
          hit("fig|1.1.peg.1", { queryId: "q2" }),
        ],
      });

      await user.click(
        screen.getByRole("checkbox", { name: "Select all rows on this page" }),
      );
      await user.click(rail().getByRole("button", { name: /^services$/i }));

      expect(
        await screen.findByRole("dialog", { name: "Services chooser" }),
      ).toHaveTextContent(/^F-1\.1\.peg\.1$/);

      expect(rail().getByRole("button", { name: /^Download/ })).toHaveAccessibleName(
        "Download (2 selected)",
      );
      await user.click(rail().getByRole("button", { name: /^Download/ }));
      expect(screen.getByRole("radio", { name: /^Selected/ })).toBeChecked();
      await user.click(screen.getByRole("button", { name: /DNA FASTA/ }));

      await waitFor(() => {
        expect(bodies).toHaveLength(1);
      });
      expect(bodies[0]).toEqual(
        expect.objectContaining({
          format: "dna-fasta",
          scope: { kind: "selected", ids: ["F-1.1.peg.1"] },
          total: 1,
          fileNameBase: "b1-blast-hits-selected",
        }),
      );
    });

    it("disables Services, Group and Features for hits on a custom database, which name no BV-BRC feature", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: [hit("WP_000001.1"), hit("WP_000002.1")] });

      await tick(user, "WP_000001.1");
      await tick(user, "WP_000002.1");

      for (const name of [/^services$/i, /^group$/i, /^features$/i]) {
        expect(rail().getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
      }
      const tile = rail().getByRole("button", { name: /^services$/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription("No BV-BRC features in this selection");
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent("No BV-BRC features in this selection");
      });
    });

    it("waits for the lookup before it offers Services for a fig| hit", async () => {
      const user = userEvent.setup();
      renderWorkspace({
        hits: [hit("fig|1.1.peg.1")],
        details: new Map(),
        detailsLoading: true,
      });

      await tick(user, "fig|1.1.peg.1");

      expect(rail().getByRole("button", { name: /^services$/i })).toHaveAttribute("aria-disabled", "true");
      const tile = rail().getByRole("button", { name: /^services$/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription("Loading feature details…");
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent("Loading feature details…");
      });
    });

    it("does not say it is loading for a custom-database selection while other hits are still looked up", async () => {
      const user = userEvent.setup();
      renderWorkspace({
        hits: [hit("fig|1.1.peg.1"), hit("WP_000001.1")],
        details: new Map(),
        detailsLoading: true,
      });

      await tick(user, "WP_000001.1");

      const tile = rail().getByRole("button", { name: /^services$/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription("No BV-BRC features in this selection");
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent("No BV-BRC features in this selection");
      });
      expect(screen.queryByText("Loading feature details…")).toBeNull();
    });

    it("turns Services, Features and Copy on for a selection whose hits were still loading once the lookup's details arrive", async () => {
      const user = userEvent.setup();
      const hits = [hit("fig|1.1.peg.1")];
      const { rerender } = renderWorkspace({
        hits,
        details: new Map(),
        detailsLoading: true,
      });

      await tick(user, "fig|1.1.peg.1");
      for (const name of [/^services$/i, /^features$/i, /^copy$/i]) {
        expect(rail().getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
      }
      const tile = rail().getByRole("button", { name: /^services$/i });
      await user.hover(tile);
      expect(tile).toHaveAccessibleDescription("Loading feature details…");
      await waitFor(() => {
        expect(
          document.querySelector('[data-slot="tooltip-content"]'),
        ).toHaveTextContent("Loading feature details…");
      });

      // The selection stays; only the lookup answers.
      rerender(workspaceElement({ hits }));

      await waitFor(() => {
        expect(rail().getByRole("button", { name: /^services$/i })).not.toHaveAttribute("aria-disabled", "true");
      });
      for (const name of [/^services$/i, /^features$/i, /^copy$/i]) {
        expect(rail().getByRole("button", { name })).not.toHaveAttribute("aria-disabled", "true");
      }
      expect(screen.queryByText("Loading feature details…")).toBeNull();
      expect(rowOf("fig|1.1.peg.1")).toHaveAttribute("data-selected", "true");
    });
  });

  describe("selection", () => {
    it("selects every hit from the header checkbox, and the panel counts hits and features", async () => {
      const user = userEvent.setup();
      renderWorkspace({
        hits: [
          hit("fig|1.1.peg.1", { queryId: "q1" }),
          hit("fig|1.1.peg.1", { queryId: "q2" }),
          hit("WP_000001.1"),
        ],
      });

      await user.click(
        screen.getByRole("checkbox", { name: "Select all rows on this page" }),
      );

      expect(bodyRows().map((row) => row.getAttribute("data-selected"))).toEqual([
        "true",
        "true",
        "true",
      ]);
      expect(screen.getByText("3 hits selected (1 feature)")).toBeInTheDocument();
      // The Download tile is over the hits themselves.
      expect(rail().getByRole("button", { name: /^Download/ })).toHaveAccessibleName(
        "Download (3 selected)",
      );
    });

    it("keeps the same hits selected when the table is sorted again, and hands the rail the same hits in the new order", async () => {
      const user = userEvent.setup();
      const open = stubWindowOpen();
      // The table opens in bit score order (one query): peg.3, peg.1, peg.2; identity order is peg.2, peg.1,
      // peg.3. The two ticked hits (peg.2, peg.1) sit at positions 2 and 1 and end at positions 0 and 1, so a
      // selection tied to display position would pick peg.3 and peg.1 after the sort instead.
      renderWorkspace({
        hits: [
          hit("fig|1.1.peg.1", { identityPercent: 90, bitScore: 100 }),
          hit("fig|1.1.peg.2", { identityPercent: 95, bitScore: 50 }),
          hit("fig|1.1.peg.3", { identityPercent: 80, bitScore: 300 }),
        ],
      });
      const stateBySubject = () =>
        Object.fromEntries(
          bodyRows().map((row) => [
            within(row).getAllByRole("cell")[2].textContent,
            row.getAttribute("data-selected"),
          ]),
        );
      const subjects = () =>
        bodyRows().map((row) => within(row).getAllByRole("cell")[2].textContent);

      await tick(user, "fig|1.1.peg.2");
      await tick(user, "fig|1.1.peg.1");
      expect(subjects()).toEqual(["fig|1.1.peg.3", "fig|1.1.peg.1", "fig|1.1.peg.2"]);
      expect(stateBySubject()).toEqual({
        "fig|1.1.peg.3": null,
        "fig|1.1.peg.1": "true",
        "fig|1.1.peg.2": "true",
      });
      expect(screen.getByText("2 hits selected (2 features)")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Sort by Identity (%)" }));

      expect(subjects()).toEqual(["fig|1.1.peg.2", "fig|1.1.peg.1", "fig|1.1.peg.3"]);
      expect(stateBySubject()).toEqual({
        "fig|1.1.peg.2": "true",
        "fig|1.1.peg.1": "true",
        "fig|1.1.peg.3": null,
      });
      expect(screen.getByText("2 hits selected (2 features)")).toBeInTheDocument();
      // The rail reads the selection in the table's order, which is now identity's (peg.2 before peg.1).
      await user.click(rail().getByRole("button", { name: /^features$/i }));
      expect(open).toHaveBeenCalledTimes(1);
      expect(open.mock.calls[0][0]).toBe(
        featuresHrefFromIds(["F-1.1.peg.2", "F-1.1.peg.1"]),
      );
    });

    it("hides and shows the detail panel from the rail's toggle", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: [hit("WP_000001.1")] });
      const customNote = /not a BV-BRC feature \(custom database\)/;

      await tick(user, "WP_000001.1");
      expect(screen.getByText(customNote)).toBeInTheDocument();

      await user.click(rail().getByRole("button", { name: "Hide details panel" }));
      expect(screen.queryByText(customNote)).toBeNull();

      await user.click(rail().getByRole("button", { name: "Show details panel" }));
      expect(screen.getByText(customNote)).toBeInTheDocument();
    });
  });

  describe("alignments", () => {
    it("opens the hit's alignment from its row button without selecting the row", async () => {
      const user = userEvent.setup();
      const hsps = [
        hsp({ num: 1 }),
        hsp({ num: 2, queryFrom: 30, queryTo: 39, hitFrom: 77, hitTo: 86 }),
      ];
      renderWorkspace({
        hits: [hit("fig|1.1.peg.1", { hsps }), hit("fig|1.1.peg.2")],
      });

      await user.click(
        screen.getByRole("button", { name: "Alignment for q1 and fig|1.1.peg.1" }),
      );

      const dialog = screen.getByRole("dialog");
      hsps.forEach((entry, index) => {
        expect(
          within(dialog).getByRole("region", {
            name: `Alignment, HSP ${String(index + 1)}`,
          }).textContent,
        ).toBe(formatAlignment(entry));
      });

      await user.click(within(dialog).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(bodyRows().map((row) => row.getAttribute("data-selected"))).toEqual([
        null,
        null,
      ]);
    });

    it("opens the same dialog from the panel's View alignment", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: [hit("WP_000001.1"), hit("WP_000002.1")] });

      await tick(user, "WP_000002.1");
      await user.click(screen.getByRole("button", { name: "View alignment" }));

      expect(
        within(screen.getByRole("dialog")).getByRole("region", {
          name: "Alignment, HSP 1",
        }),
      ).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toHaveTextContent("WP_000002.1");
    });
  });

  describe("its layout", () => {
    it("puts the alerts it is given under the toolbar and over the table, in the grid card of the workspace's table column", () => {
      renderWorkspace({
        hits: twoFeatures,
        alerts: <p>No hits for q2</p>,
      });

      const table = screen.getByRole("region", { name: "BLAST hits" });
      const note = screen.getByText("No hits for q2");
      // The DataTable's root is a direct child of the workspace's table column (the toolbar's column, the main
      // panel's content), so the column's height is the table's.
      const column = document.querySelector(
        "[data-slot='resource-workspace-main']",
      );
      const tableRoot = [...(column?.children ?? [])].find((child) =>
        child.contains(table),
      );
      expect(tableRoot).toHaveClass("min-h-0", "flex-1", "overflow-hidden");
      expect(column?.contains(note)).toBe(true);
      // One grid card: the toolbar is its top strip, the notes under it, then the table.
      expect(tableRoot).toHaveAttribute("data-grid-card");
      expect(tableRoot).toContainElement(
        screen.getByRole("toolbar", { name: "Filters" }),
      );
      expect(tableRoot).toContainElement(note);
      expect(
        screen.getByRole("searchbox").compareDocumentPosition(note) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        note.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  describe("the toolbar", () => {
    // Three queries' hits; the lookup names each fig| subject's product "Product of <subject>".
    const toolbarHits = [
      hit("fig|1.1.peg.1", { queryId: "q1" }),
      hit("fig|1.1.peg.2", { queryId: "q2" }),
      hit("fig|1.1.peg.3", { queryId: "q2" }),
      hit("WP_000001.1", { queryId: "q3" }),
    ];

    function subjects(): string[] {
      return bodyRows().map(
        (row) => within(row).getAllByRole("cell")[2].textContent,
      );
    }

    /**
     * Types into the keyword box; the toolbar commits it after its debounce. A change event, not `user.type`: with a
     * hit selected the detail panel is open, and the stubbed panel geometry lets the resize handle take a pointer
     * press anywhere, so a click would move focus off the box (jsdom only).
     */
    function typeKeyword(text: string) {
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: text },
      });
    }

    async function openAll(user: ReturnType<typeof userEvent.setup>) {
      await user.click(rail().getByRole("button", { name: /^Download/ }));
      return screen.getByRole("radio", { name: /^All/ }).closest("label");
    }

    it("is the collection toolbar: keyword, Filters and Columns over the table", () => {
      renderWorkspace({ hits: toolbarHits });

      expect(screen.getByRole("searchbox")).toHaveAttribute(
        "placeholder",
        "Search keywords…",
      );
      expect(
        screen.getByRole("button", { name: /^Filters/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Columns 14/14 shown" }),
      ).toBeInTheDocument();
      expect(
        screen
          .getByRole("searchbox")
          .compareDocumentPosition(
            screen.getByRole("region", { name: "BLAST hits" }),
          ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("narrows the table and the Download tile's All to the hits the keyword names", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: toolbarHits });

      typeKeyword("product of fig|1.1.peg.2");

      await waitFor(() => {
        expect(subjects()).toEqual(["fig|1.1.peg.2"]);
      });
      expect(await openAll(user)).toHaveTextContent("All1");
    });

    it("narrows the table and the Download tile's All with a Filters pick", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: toolbarHits });

      await user.click(screen.getByRole("button", { name: /^Filters/ }));
      await user.click(
        within(
          await screen.findByRole("listbox", { name: "Query values" }),
        ).getByRole("option", { name: /^q2/ }),
      );

      await waitFor(() => {
        expect(subjects()).toEqual(["fig|1.1.peg.2", "fig|1.1.peg.3"]);
      });
      await user.keyboard("{Escape}");
      expect(await openAll(user)).toHaveTextContent("All2");
    });

    it("says no hit matches when the keyword leaves none", async () => {
      renderWorkspace({ hits: toolbarHits });

      typeKeyword("no such hit");

      expect(
        await screen.findByText("No hits match the keyword and filters."),
      ).toBeInTheDocument();
    });

    it("starts a new selection with a new keyword, as a collection's search does", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: toolbarHits });
      await tick(user, "fig|1.1.peg.2", "q2");
      expect(rail().getByRole("button", { name: /^Download/ })).toHaveAccessibleName(
        "Download (1 selected)",
      );
      expect(railLabels()[0]).toBe("Hide details panel");

      typeKeyword("peg");

      await waitFor(() => {
        expect(subjects()).toHaveLength(3);
      });
      expect(bodyRows().map((row) => row.getAttribute("data-selected"))).toEqual([
        null,
        null,
        null,
      ]);
      expect(rail().getByRole("button", { name: /^Download/ })).toHaveTextContent(
        /^Download$/,
      );
      // Nothing selected, so the detail panel is closed again.
      expect(railLabels()[0]).toBe("Show details panel");
    });

    it("starts a new selection with a new filter", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: toolbarHits });
      await tick(user, "fig|1.1.peg.2", "q2");

      await user.click(screen.getByRole("button", { name: /^Filters/ }));
      await user.click(
        within(
          await screen.findByRole("listbox", { name: "Query values" }),
        ).getByRole("option", { name: /^q2/ }),
      );

      await waitFor(() => {
        expect(subjects()).toHaveLength(2);
      });
      await user.keyboard("{Escape}");
      expect(bodyRows().map((row) => row.getAttribute("data-selected"))).toEqual([
        null,
        null,
      ]);
      expect(rail().getByRole("button", { name: /^Download/ })).toHaveTextContent(
        /^Download$/,
      );
    });

    // How the layout is saved and shared is blast-hits-table.test.tsx's; this checks the toolbar and table share one.
    it("hides a column in the table from the toolbar's Columns menu", async () => {
      const user = userEvent.setup();
      renderWorkspace({ hits: toolbarHits });
      const headers = () =>
        within(screen.getByRole("region", { name: "BLAST hits" }))
          .getAllByRole("columnheader")
          .map((header) => header.textContent);
      expect(headers()).toContain("Gene");

      await user.click(screen.getByRole("button", { name: /^Columns/ }));
      await user.click(
        await screen.findByRole("option", {
          name: "Gene, shown, position 5 of 14",
        }),
      );

      await waitFor(() => {
        expect(headers()).not.toContain("Gene");
      });
      expect(headers()).toContain("Product");
    });

    it("holds the Genome and Product filters as loading while the lookup runs, and only those", async () => {
      const user = userEvent.setup();
      renderWorkspace({
        hits: toolbarHits,
        details: new Map(),
        detailsLoading: true,
      });

      await user.click(screen.getByRole("button", { name: /^Filters/ }));
      const values = (name: string) =>
        screen.getByRole("listbox", { name: `${name} values` });
      expect(
        await screen.findByRole("listbox", { name: "Query values" }),
      ).not.toHaveAttribute("aria-busy");
      for (const name of ["Genome", "Product"]) {
        await user.click(screen.getByRole("option", { name }));
        expect(values(name)).toHaveAttribute("aria-busy", "true");
      }
      await user.click(screen.getByRole("option", { name: "Identity" }));
      expect(values("Identity")).not.toHaveAttribute("aria-busy");
    });
  });
});
