import type { ReactNode } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";
import {
  applyHitDetails,
  indexHitDetails,
} from "@/lib/blast/hit-details";
import { AuthBoundary } from "@/lib/auth/provider";
import { guideUrls } from "@/lib/guides/guide-urls";
import {
  hitTableText,
  parseBlastOutput,
} from "@/lib/blast/parse-blast-output";
import sample from "@/lib/blast/__tests__/fixtures/blast-out.sample.json";
import metadataEmpty from "@/lib/blast/__tests__/fixtures/blast-out.metadata.empty.json";
import { featureHref } from "@/lib/views/hrefs";
import type { JobListItem } from "@/types/workspace";
import BlastResultsView from "../blast-results-view";
import { maxBlastResultBytes } from "../load-blast-result";

const searchParamsRef = { current: new URLSearchParams() };

// The page's view rail reads `?tab=` once, when it mounts.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => searchParamsRef.current,
  usePathname: () => "/jobs/123",
  useParams: () => ({}),
}));
vi.mock("@tanstack/react-hotkeys", () => ({ useHotkey: vi.fn() }));

beforeEach(() => {
  searchParamsRef.current = new URLSearchParams();
  window.history.replaceState(null, "", "/jobs/123");
  // The hit table's column layout is saved per browser; every test starts from the defaults.
  localStorage.clear();
});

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

// DataTable measures column text on a canvas, which jsdom does not implement.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

const jsonUrl = "/api/workspace/view/u@bvbrc/home/.b1/blast_out.json";
const metadataUrl =
  "/api/workspace/view/u@bvbrc/home/.b1/blast_out.metadata.json";
const lookupUrl = "/api/data/genome_feature";

const task: JobListItem = {
  id: "123",
  app: "Homology",
  status: "completed",
  submit_time: "2026-11-25T10:00:00Z",
  completed_time: "2026-11-25T10:05:00Z",
  owner: "u@bvbrc",
  parameters: { output_path: "/u@bvbrc/home", output_file: "b1" },
};

const sampleHits = parseBlastOutput(sample, null).hits;
const firstSubject = "fig|1033744.3.peg.357";

interface LookupBody {
  operation: string;
  rql: string;
  fields: string[];
  limit: number;
}

function lookedUpIds(body: LookupBody): string[] {
  return [...body.rql.matchAll(/fig%7C[^,)]+/g)].map((match) =>
    decodeURIComponent(match[0]),
  );
}

/** The Data API's row for a subject, as the lookup's `fields` return it. */
function featureRow(patricId: string): Record<string, unknown> {
  return {
    patric_id: patricId,
    feature_id: `F-${patricId.replace("fig|", "")}`,
    genome_id: patricId.replace(/^fig\|/, "").split(".").slice(0, 2).join("."),
    genome_name: `Genome of ${patricId}`,
    product: `Product of ${patricId}`,
    gene: `gene-${patricId.replace("fig|", "")}`,
    refseq_locus_tag: `RS-${patricId.replace("fig|", "")}`,
  };
}

function serveResult({
  json = sample,
  metadata = metadataEmpty,
}: { json?: JsonBodyType; metadata?: JsonBodyType } = {}) {
  server.use(
    http.get(jsonUrl, () => HttpResponse.json(json)),
    http.get(metadataUrl, () => HttpResponse.json(metadata)),
  );
}

/** Answers each lookup with a row per requested id; returns the bodies received. */
function serveLookup() {
  const bodies: LookupBody[] = [];
  server.use(
    http.post(lookupUrl, async ({ request }) => {
      const body = (await request.json()) as LookupBody;
      bodies.push(body);
      return HttpResponse.json({ rows: lookedUpIds(body).map(featureRow) });
    }),
  );
  return bodies;
}

function renderView(forTask: JobListItem = task) {
  const Queries = createQueryClientWrapper();
  // The rail's GROUP action reads the signed-in user, as on the job page.
  return render(<BlastResultsView task={forTask} />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AuthBoundary user={testAuthUser}>
        <Queries>{children}</Queries>
      </AuthBoundary>
    ),
  });
}

/** The body rows of the hit table, header row left out. */
function bodyRows(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

/** Cell 0 is the row's select checkbox. */
const subjectColumn = 2;
const genomeColumn = 3;
const productColumn = 4;

function columnTexts(columnIndex: number): string[] {
  return bodyRows().map(
    (row) => within(row).getAllByRole("cell")[columnIndex].textContent,
  );
}

/** A BLAST result with one query and `count` `fig|` hits. */
function rawBlastOutput(
  queries: { id: string; subjects: string[] }[],
): JsonBodyType {
  return queries.map(({ id, subjects }) => ({
    report: {
      program: "blastp",
      results: {
        search: {
          query_id: id,
          query_len: 100,
          hits: subjects.map((subjectId) => ({
            num: 1,
            len: 100,
            description: [
              { id: subjectId, accession: subjectId, title: "", taxid: 0 },
            ],
            hsps: [
              {
                num: 1,
                bit_score: 100,
                score: 250,
                evalue: 1e-20,
                identity: 90,
                positive: 95,
                gaps: 0,
                align_len: 100,
                query_from: 1,
                query_to: 100,
                hit_from: 1,
                hit_to: 100,
                qseq: "MKTAYIAKQR",
                hseq: "MKTAYIAKQR",
                midline: "MKTAYIAKQR",
              },
            ],
          })),
        },
      },
    },
  }));
}

describe("BlastResultsView", () => {
  describe("the page", () => {
    /** The section a rail view sits in; a hidden one has no accessible name, so it is found by its label. */
    function viewSection(name: string): HTMLElement {
      const element = document.querySelector(`section[aria-label="${name}"]`);
      if (!(element instanceof HTMLElement)) throw new Error(`No ${name} view`);
      return element;
    }

    function railButton(name: string): HTMLElement {
      return within(
        screen.getByRole("navigation", { name: "Job views" }),
      ).getByRole("button", { name });
    }

    // The shell's own tests cover the header, switching views and keeping them mounted; this pins what BLAST hands it.
    it("opens ?tab=hits on its Hits view, the hit table's, first in the rail with the hits icon", async () => {
      searchParamsRef.current = new URLSearchParams("tab=hits");
      serveResult();
      serveLookup();

      renderView();
      const table = await screen.findByRole("region", { name: "BLAST hits" });

      expect(
        within(screen.getByRole("navigation", { name: "Job views" }))
          .getAllByRole("button", { name: /^(Hits|Logs|Job details)$/ })
          .map((button) => button.textContent),
      ).toEqual(["Hits", "Logs", "Job details"]);
      expect(railButton("Hits")).toHaveAttribute("aria-current", "page");
      expect(railButton("Hits").querySelector("svg")).toHaveClass(
        "lucide-list-checks",
      );
      expect(viewSection("Hits")).not.toHaveAttribute("hidden");
      expect(viewSection("Hits")).toContainElement(table);
      expect(viewSection("Logs")).toHaveAttribute("hidden");
    });

    it("names the BLAST program in the header once the result is read, from the one request the hits use", async () => {
      let reads = 0;
      server.use(
        http.get(jsonUrl, () => {
          reads += 1;
          return HttpResponse.json(sample);
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      serveLookup();

      renderView();

      await waitFor(() => {
        expect(screen.getByRole("banner")).toHaveTextContent(/Job 123.*blastp/);
      });
      expect(screen.getByRole("region", { name: "BLAST hits" })).toBeInTheDocument();
      expect(reads).toBe(1);
    });

    it("gives the header the BLAST quick reference as its guide icon", async () => {
      serveResult();
      serveLookup();

      renderView();
      await screen.findByRole("region", { name: "BLAST hits" });

      expect(
        within(screen.getByRole("banner")).getByRole("link", {
          name: "User guide (opens in a new tab)",
        }),
      ).toHaveAttribute("href", guideUrls.blast);
    });

    it("puts the workspace straight in the Hits view and the table straight in the workspace's table column, so the height reaches the table", async () => {
      serveResult();
      serveLookup();

      renderView();

      const table = await screen.findByRole("region", { name: "BLAST hits" });
      const hits = viewSection("Hits");
      const workspace = hits.querySelector("[data-layout]");
      expect(workspace?.parentElement).toBe(hits);
      expect(workspace).toHaveClass("flex-1", "min-h-0");
      expect(hits).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
      // The table column is the rail's sibling; the DataTable's root is its direct child.
      const column = within(hits).getByRole("complementary").previousElementSibling;
      const tableRoot = [...(column?.children ?? [])].find((child) =>
        child.contains(table),
      );
      expect(tableRoot).toHaveClass("min-h-0", "flex-1", "overflow-hidden");
    });

    it("runs the workspace to the page's right edge: nothing between it and the edge pads it", async () => {
      serveResult();
      serveLookup();

      renderView();

      await screen.findByRole("region", { name: "BLAST hits" });
      const hits = viewSection("Hits");
      const workspace = hits.querySelector("[data-layout]");
      expect(workspace?.className).not.toMatch(/(?:^|\s)(?:p|px|pr|m|mx|mr)-/);
      expect(hits.className).not.toMatch(/(?:^|\s)(?:p|px|pr|m|mx|mr)-/);
      // The fill region around the views cancels the page's gutter, so the rail and detail panel sit flush.
      expect(hits.parentElement).toHaveClass("-mr-2", "sm:-mr-3", "lg:-mr-4");
    });

    it.each([
      [
        "while the result loads",
        () => {
          serveResult();
          serveLookup();
          renderView();
          return screen.getByRole("status", { name: "Loading BLAST results" });
        },
      ],
      [
        "with no hits",
        async () => {
          serveResult({ json: rawBlastOutput([{ id: "q1", subjects: [] }]) });
          serveLookup();
          renderView();
          return screen.findByText("BLAST finished with no hits");
        },
      ],
      [
        "when the result cannot be read",
        async () => {
          server.use(
            http.get(jsonUrl, () =>
              HttpResponse.json(
                { error: "The workspace service did not respond", code: "x" },
                { status: 502 },
              ),
            ),
            http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
          );
          renderView();
          return screen.findByRole("alert");
        },
      ],
      [
        "when the job recorded no output location",
        () => {
          renderView({ ...task, parameters: {} });
          return screen.getByRole("alert");
        },
      ],
    ])("keeps the right gutter itself %s", async (_name, show) => {
      const element = await show();

      // The Hits view runs to the page's edge (`-mr-2 sm:-mr-3 lg:-mr-4`), so a state with no workspace in it pads its
      // own right side with the shell's responsive gutter, not a fixed `pr-4` that would sit too close to the edge
      // below `lg`.
      const gutter = element.closest(".pr-2");
      expect(gutter).not.toBeNull();
      expect(gutter).toHaveClass("pr-2", "sm:pr-3", "lg:pr-4");
      expect(gutter).not.toHaveClass("pr-4");
      expect(viewSection("Hits")).toContainElement(element);
    });
  });

  describe("the hit table", () => {
    it("shows a skeleton while the result loads, then the table", async () => {
      serveResult();
      serveLookup();

      renderView();

      expect(
        screen.getByRole("status", { name: "Loading BLAST results" }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole("region", { name: "BLAST hits" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("status", { name: "Loading BLAST results" }),
      ).not.toBeInTheDocument();
    });

    it("shows the real result, whose metadata is {}, one row per hit, each query's hits together with the best bit score first", async () => {
      serveResult();
      serveLookup();

      renderView();

      await screen.findByRole("region", { name: "BLAST hits" });
      expect(bodyRows()).toHaveLength(sampleHits.length);
      // Grouped by query (729... before 1739254...), best bit score first: query 2's three hits, then query 1's.
      expect(columnTexts(subjectColumn)).toEqual([
        "fig|1423722.3.peg.1534",
        "fig|910314.3.peg.576",
        "fig|883112.3.peg.633",
        "fig|1033744.3.peg.357",
        "fig|596329.3.peg.454",
        "fig|1339252.3.peg.1662",
      ]);
    });

    // The table's own tests cover each cell's placeholder; this checks the page hands the table the lookup's loading state.
    it("links the genome and feature from the fig| id, with placeholders for the names, until the lookup returns, then the lookup's values", async () => {
      serveResult();
      let releaseLookup: () => void = () => undefined;
      const lookupHeld = new Promise<void>((resolve) => {
        releaseLookup = resolve;
      });
      server.use(
        http.post(lookupUrl, async ({ request }) => {
          const body = (await request.json()) as LookupBody;
          await lookupHeld;
          return HttpResponse.json({ rows: lookedUpIds(body).map(featureRow) });
        }),
      );

      renderView();

      await screen.findByRole("region", { name: "BLAST hits" });
      expect(
        screen.getByRole("link", { name: "Genome 1033744.3, name loading" }),
      ).toHaveAttribute("href", "/genome/1033744.3");
      expect(screen.getByRole("link", { name: firstSubject })).toHaveAttribute(
        "href",
        featureHref(firstSubject),
      );
      expect(screen.getAllByText("Loading product")).toHaveLength(
        sampleHits.length,
      );

      releaseLookup();

      expect(
        await screen.findByRole("link", {
          name: `Genome of ${firstSubject}`,
        }),
      ).toHaveAttribute("href", "/genome/1033744.3");
      expect(screen.getByRole("link", { name: firstSubject })).toHaveAttribute(
        "href",
        "/feature/F-1033744.3.peg.357",
      );
      expect(screen.getByText(`Product of ${firstSubject}`)).toBeInTheDocument();
      expect(screen.queryByText("Loading product")).not.toBeInTheDocument();
    });

    it("starts the lookup only after the result file is parsed, sending the unique fig| subjects in one request", async () => {
      let releaseResult: () => void = () => undefined;
      const resultHeld = new Promise<void>((resolve) => {
        releaseResult = resolve;
      });
      server.use(
        http.get(jsonUrl, async () => {
          await resultHeld;
          return HttpResponse.json(sample);
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      const bodies = serveLookup();

      renderView();

      await settleBackgroundWork();
      expect(bodies).toHaveLength(0);

      releaseResult();

      await waitFor(() => {
        expect(bodies).toHaveLength(1);
      });
      expect(lookedUpIds(bodies[0]).sort()).toEqual(
        sampleHits.map((hit) => hit.subjectId).sort(),
      );
      expect(bodies[0]).toEqual(
        expect.objectContaining({
          operation: "export",
          fields: [
            "patric_id",
            "feature_id",
            "genome_id",
            "genome_name",
            "product",
            "gene",
            "refseq_locus_tag",
          ],
        }),
      );
    });

  });

  describe("a lookup that fails", () => {
    function serveFailingLookup() {
      let calls = 0;
      server.use(
        http.post(lookupUrl, () => {
          calls += 1;
          return HttpResponse.json(
            { error: "The Data API did not respond", code: "upstream" },
            { status: 502 },
          );
        }),
      );
      return () => calls;
    }

    it("keeps the table, shows a dash for the names, says why in a non-blocking alert, and tells the rail the lookup failed", async () => {
      const user = userEvent.setup();
      serveResult();
      serveFailingLookup();

      renderView();

      expect(
        await screen.findByText(
          "Genome, product, gene and locus tag details could not be loaded: The Data API did not respond",
          {},
          { timeout: 5_000 },
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "BLAST hits" })).toBeInTheDocument();
      expect(bodyRows()).toHaveLength(sampleHits.length);
      expect(screen.queryByText("Loading product")).not.toBeInTheDocument();
      const firstRow = bodyRows().find((row) =>
        within(row).queryByText(firstSubject),
      );
      expect(firstRow).toBeDefined();
      if (!firstRow) return;
      const cells = within(firstRow).getAllByRole("cell");
      expect(cells[productColumn]).toHaveTextContent("—");
      // The genome link needs no lookup.
      expect(
        within(cells[genomeColumn]).getByRole("link", { name: "Genome 1033744.3" }),
      ).toHaveAttribute("href", "/genome/1033744.3");

      // A fig| hit with no feature id because the lookup failed, not because it names no BV-BRC feature.
      await user.click(within(firstRow).getByRole("checkbox"));
      const services = within(screen.getByRole("complementary")).getByRole(
        "button",
        { name: /^services$/i },
      );
      expect(services).toBeDisabled();
      await user.hover(services);
      expect(
        await screen.findAllByText(
          "Feature details could not be loaded; see the message above.",
        ),
      ).not.toHaveLength(0);
    });

    it("loads the names when Retry is pressed after the Data API recovers", async () => {
      const user = userEvent.setup();
      serveResult();
      serveFailingLookup();
      renderView();
      const retry = await screen.findByRole(
        "button",
        { name: "Retry" },
        { timeout: 5_000 },
      );
      serveLookup();

      await user.click(retry);

      expect(
        await screen.findByText(`Product of ${firstSubject}`),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/could not be loaded/),
      ).not.toBeInTheDocument();
    });
  });

  describe("queries without hits", () => {
    it("names a query that found nothing in an alert, beside the table of the others", async () => {
      const [first, second] = sample as {
        report: { results: { search: Record<string, unknown> } };
      }[];
      const withEmptyQuery = [
        first,
        {
          report: {
            ...second.report,
            results: {
              search: { ...second.report.results.search, query_id: "q2", hits: [] },
            },
          },
        },
      ];
      serveResult({ json: withEmptyQuery });
      serveLookup();

      renderView();

      expect(await screen.findByText("No hits for q2")).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "BLAST hits" })).toBeInTheDocument();
      expect(bodyRows()).toHaveLength(3);
    });

    it.each([
      [12, "No hits for q2, q3, q4, q5, q6, q7, q8, q9, q10, q11 and 2 more"],
      [10, "No hits for q2, q3, q4, q5, q6, q7, q8, q9, q10, q11"],
    ])(
      "names the first ten of %i and counts the rest",
      async (withoutHits, text) => {
        const queries = Array.from({ length: withoutHits + 1 }, (_, index) => ({
          id: `q${String(index + 1)}`,
          subjects: index === 0 ? ["fig|1.1.peg.1"] : [],
        }));
        serveResult({ json: rawBlastOutput(queries) });
        serveLookup();

        renderView();

        // Exact text, so ten queries never read "and 0 more".
        expect(await screen.findByText(text)).toBeInTheDocument();
      },
    );

    it("says BLAST finished with no hits, which is not an error", async () => {
      serveResult({
        json: rawBlastOutput([
          { id: "q1", subjects: [] },
          { id: "q2", subjects: [] },
        ]),
      });
      const bodies = serveLookup();

      renderView();

      expect(
        await screen.findByText("BLAST finished with no hits"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "BLAST searched 2 queries and found no hits for any of them.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "BLAST hits" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/^No hits for/)).not.toBeInTheDocument();
      expect(bodies).toHaveLength(0);
      expect(
        screen.queryByRole("button", { name: "Retry" }),
      ).not.toBeInTheDocument();
    });

    it("says BLAST finished with no hits for an empty result list", async () => {
      serveResult({ json: [] });

      renderView();

      expect(
        await screen.findByText("BLAST finished with no hits"),
      ).toBeInTheDocument();
    });
  });

  describe("when blast_out.json cannot be read", () => {
    it.each([
      [404, "The file blast_out.json was not found"],
      [502, "The workspace service did not respond"],
    ])(
      "shows the route's message for a %i, with a Retry that loads the table",
      async (status, message) => {
        const user = userEvent.setup();
        server.use(
          http.get(jsonUrl, () =>
            HttpResponse.json({ error: message, code: "upstream" }, { status }),
          ),
          http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
        );
        renderView();

        // The result query keeps the app's default retry (`shouldRetryBlastResult`): a 404 is read once more after
        // TanStack Query's 1 s delay before it shows; a 502 is an outage and shows at once.
        const alert = await screen.findByRole("alert", {}, { timeout: 3_000 });
        expect(alert).toHaveTextContent("Could not load the BLAST results");
        expect(alert).toHaveTextContent(message);
        expect(
          screen.queryByRole("region", { name: "BLAST hits" }),
        ).not.toBeInTheDocument();

        serveResult();
        serveLookup();
        await user.click(within(alert).getByRole("button", { name: "Retry" }));

        expect(
          await screen.findByRole("region", { name: "BLAST hits" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      },
    );

    it("drops the failed run's error kept during Retry when a re-run with the same output name completes", async () => {
      const user = userEvent.setup();
      server.use(
        http.get(jsonUrl, () =>
          HttpResponse.json(
            { error: "The workspace service did not respond", code: "upstream" },
            { status: 502 },
          ),
        ),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      const { rerender } = renderView();
      const alert = await screen.findByRole("alert");
      // Every read from here on waits, so the Retry and the re-run's read are both in flight.
      let releaseResult: () => void = () => undefined;
      const resultHeld = new Promise<void>((resolve) => {
        releaseResult = resolve;
      });
      server.use(
        http.get(jsonUrl, async () => {
          await resultHeld;
          return HttpResponse.json(sample);
        }),
      );
      serveLookup();
      await user.click(within(alert).getByRole("button", { name: "Retry" }));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The workspace service did not respond",
      );

      rerender(
        <BlastResultsView
          task={{ ...task, completed_time: "2026-11-25T11:00:00Z" }}
        />,
      );

      expect(
        await screen.findByRole("status", { name: "Loading BLAST results" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      releaseResult();
      expect(
        await screen.findByRole("region", { name: "BLAST hits" }),
      ).toBeInTheDocument();
    });

    it("shows the parser's message for a file that is not a BLAST result", async () => {
      serveResult({ json: { not: "a list" } });

      renderView();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("blast_out.json is not a BLAST result list");
    });

    it("shows a readable message for a file that is not JSON", async () => {
      server.use(
        http.get(jsonUrl, () => new HttpResponse("<html>oops</html>")),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );

      renderView();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("blast_out.json is not valid JSON");
    });
  });

  // Which failures are retried is `shouldRetryBlastResult`'s, unit-tested in load-blast-result.test.ts; these check the
  // page's query uses it.
  describe("retrying the result file", () => {
    function countResultRequests(answer: () => Response) {
      const requests = { count: 0 };
      server.use(
        http.get(jsonUrl, () => {
          requests.count += 1;
          return answer();
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      return requests;
    }

    it("downloads an oversized result once, never again on retry", async () => {
      // Fake timers that still follow real time, so the alert is found as usual; the jump below then runs any retry
      // TanStack Query had scheduled (its first waits 1 s) however slow the machine is.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const requests = countResultRequests(
          () =>
            new HttpResponse("[]", {
              headers: { "content-length": String(maxBlastResultBytes + 1) },
            }),
        );

        renderView();

        // A retried result shows its alert only once the retry fails too, so the wait leaves room for one.
        await screen.findByRole("alert", {}, { timeout: 3_000 });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000);
        });
        await act(async () => {
          await settleBackgroundWork();
        });
        expect(requests.count).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("retries a transient server error once, as the app's default does", async () => {
      const requests = countResultRequests(() =>
        HttpResponse.json({ error: "boom", code: "upstream" }, { status: 500 }),
      );

      renderView();

      await waitFor(
        () => {
          expect(requests.count).toBe(2);
        },
        { timeout: 3_000 },
      );
      expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    });
  });

  describe("blast_out.metadata.json", () => {
    // The real result's metadata is {}, which every other test serves.
    it.each([
      ["a 404", () => HttpResponse.json({ error: "not found" }, { status: 404 })],
      ["a malformed file", () => new HttpResponse("{not json")],
    ])("is not needed: %s leaves the table as it is", async (_name, answer) => {
      server.use(
        http.get(jsonUrl, () => HttpResponse.json(sample)),
        http.get(metadataUrl, answer),
      );
      serveLookup();

      renderView();

      expect(
        await screen.findByRole("region", { name: "BLAST hits" }),
      ).toBeInTheDocument();
      expect(bodyRows()).toHaveLength(sampleHits.length);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("gives product and genome name straight away when it has them, and the lookup does not overwrite them", async () => {
      serveResult({
        metadata: {
          [firstSubject]: {
            function: "Metadata product",
            genome_name: "Metadata genome",
          },
        },
      });
      serveLookup();

      renderView();

      expect(await screen.findByText("Metadata product")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Metadata genome" }),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(
          screen.getByText(`Product of ${sampleHits[3].subjectId}`),
        ).toBeInTheDocument();
      });
      expect(screen.getByText("Metadata product")).toBeInTheDocument();
      expect(
        screen.queryByText(`Product of ${firstSubject}`),
      ).not.toBeInTheDocument();
    });
  });

  describe("a result too large to parse", () => {
    it("does not parse it, and offers the raw file with its size", async () => {
      server.use(
        // A body that would parse to "no hits" if it were read as the result.
        http.get(jsonUrl, () => {
          return new HttpResponse("[]", {
            headers: { "content-length": String(maxBlastResultBytes + 1) },
          });
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );

      renderView();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("30.0 MB");
      const download = within(alert).getByRole("link", {
        name: /Download blast_out\.json/,
      });
      expect(download).toHaveAttribute("href", jsonUrl);
      expect(download).toHaveAttribute("download");
      expect(
        screen.queryByText("BLAST finished with no hits"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "BLAST hits" }),
      ).not.toBeInTheDocument();
    });

    // load-blast-result.test.ts covers where the read stops and the size right at the limit; this checks the page's alert.
    it("offers the raw file for a streamed body that passes the limit with no content-length, as a compressed production response arrives", async () => {
      const megabyte = new Uint8Array(1024 * 1024).fill(0x20);
      let sentMegabytes = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sentMegabytes >= 40) {
            controller.close();
            return;
          }
          sentMegabytes += 1;
          controller.enqueue(megabyte);
        },
      });
      server.use(
        http.get(jsonUrl, () => new HttpResponse(body)),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );

      renderView();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "blast_out.json is over the 30.0 MB this page can show.",
      );
      expect(
        within(alert).getByRole("link", { name: /Download blast_out\.json/ }),
      ).toHaveAttribute("href", jsonUrl);
    });
  });

  describe("downloading the hit table", () => {
    /** Stubs the browser's file save for one test, restored when it finishes whether it passed or failed. */
    function stubFileSave() {
      const createObjectUrl = vi.fn<(blob: Blob) => string>(
        () => "blob:blast-hits",
      );
      const urlBefore = {
        createObjectURL: Object.getOwnPropertyDescriptor(URL, "createObjectURL"),
        revokeObjectURL: Object.getOwnPropertyDescriptor(URL, "revokeObjectURL"),
      };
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
      onTestFinished(() => {
        click.mockRestore();
        for (const [name, descriptor] of Object.entries(urlBefore)) {
          if (descriptor) Object.defineProperty(URL, name, descriptor);
          else Reflect.deleteProperty(URL, name);
        }
      });
      return { createObjectUrl, click };
    }

    /** The rail's one Download tile, opened; its trigger's name starts with a spinner's while a format is held. */
    async function openDownload(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole("button", { name: /DOWNLOAD/ }));
      return within(screen.getByRole("dialog", { name: "Download BLAST hits" }));
    }

    it.each([
      ["Text", "b1-blast-hits.txt", "tsv"],
      ["CSV", "b1-blast-hits.csv", "csv"],
    ] as const)(
      "downloads every hit as %s from the Download tile's All, with the names the lookup found",
      async (format, fileName, fileFormat) => {
        const user = userEvent.setup();
        serveResult();
        serveLookup();
        const { createObjectUrl, click } = stubFileSave();
        renderView();
        await screen.findByText(`Product of ${firstSubject}`);

        const tile = await openDownload(user);
        expect(tile.getByRole("radio", { name: /^All/ })).toBeChecked();
        await user.click(
          tile.getByRole("button", { name: new RegExp(`${format}$`) }),
        );

        expect(createObjectUrl).toHaveBeenCalledTimes(1);
        const blob = createObjectUrl.mock.calls[0][0];
        const details = indexHitDetails(
          sampleHits.map((hit) => featureRow(hit.subjectId)),
        );
        // Every hit, in the table's order (by query, best bit score first).
        const tableOrder = columnTexts(subjectColumn).map((subjectId) =>
          applyHitDetails(sampleHits, details).find(
            (hit) => hit.subjectId === subjectId,
          ),
        );
        expect(await blob.text()).toBe(
          hitTableText(
            tableOrder.filter((hit) => hit !== undefined),
            details,
            fileFormat,
          ),
        );
        expect(click).toHaveBeenCalledTimes(1);
        expect(click.mock.contexts[0]).toHaveProperty("download", fileName);
      },
    );

    it("writes legacy's columns, with the lookup's gene and RefSeq locus tag and the first HSP's subject coordinates, in both files", async () => {
      const user = userEvent.setup();
      serveResult();
      serveLookup();
      const { createObjectUrl } = stubFileSave();
      renderView();
      await screen.findByText(`Product of ${firstSubject}`);
      const peg = firstSubject.replace("fig|", "");
      const [firstHit] = sampleHits;

      const downloaded = async (format: string) => {
        const tile = await openDownload(user);
        await user.click(
          tile.getByRole("button", { name: new RegExp(`${format}$`) }),
        );
        await user.keyboard("{Escape}");
        const blob = createObjectUrl.mock.calls.at(-1)?.[0];
        return blob ? blob.text() : "";
      };
      const firstHitLine = (text: string) =>
        text.split("\n").find((line) => line.includes(firstSubject)) ?? "";
      const expectedRow = [
        firstHit.queryId,
        firstHit.subjectId,
        `Genome of ${firstSubject}`,
        "1033744.3",
        `RS-${peg}`,
        `gene-${peg}`,
        `Product of ${firstSubject}`,
        "639",
        "639",
        "98.75",
        "100",
        "100",
        "1297.72",
        "0",
        "1",
        "639",
      ];
      const expectedHeader = [
        "Query ID",
        "Subject ID",
        "Genome name",
        "Genome ID",
        "RefSeq locus tag",
        "Gene",
        "Product",
        "Subject length",
        "Alignment length",
        "Identity %",
        "Query cover %",
        "Subject cover %",
        "Bit score",
        "E-value",
        "Hit from",
        "Hit to",
      ];

      const tsv = await downloaded("Text");
      expect(tsv.split("\n")[0].split("\t")).toEqual(expectedHeader);
      expect(firstHitLine(tsv).split("\t")).toEqual(expectedRow);

      const csv = await downloaded("CSV");
      expect(csv.split("\n")[0]).toBe(
        expectedHeader.map((name) => `"${name}"`).join(","),
      );
      expect(firstHitLine(csv)).toBe(
        expectedRow.map((cell) => `"${cell}"`).join(","),
      );
    });

    it("has one download, the rail's tile: no separate hit table button", async () => {
      serveResult();
      serveLookup();
      renderView();

      const table = await screen.findByRole("region", { name: "BLAST hits" });
      expect(
        screen.queryByRole("button", { name: "Download hit table" }),
      ).toBeNull();
      expect(screen.getAllByRole("button", { name: /DOWNLOAD/ })).toHaveLength(1);
      const rail = within(
        within(table.closest("section") ?? document.body).getByRole(
          "complementary",
        ),
      );
      expect(rail.getByRole("button", { name: /DOWNLOAD/ })).toBeInTheDocument();
    });

    it("waits for the lookup before it offers the hit table, so the file never has blank names", async () => {
      const user = userEvent.setup();
      serveResult();
      let releaseLookup: () => void = () => undefined;
      const lookupHeld = new Promise<void>((resolve) => {
        releaseLookup = resolve;
      });
      server.use(
        http.post(lookupUrl, async ({ request }) => {
          const body = (await request.json()) as LookupBody;
          await lookupHeld;
          return HttpResponse.json({ rows: lookedUpIds(body).map(featureRow) });
        }),
      );
      renderView();
      await screen.findByRole("region", { name: "BLAST hits" });

      // A held format's name ends in its spinner's, so the names are matched anywhere.
      const formats = [/Text/, /CSV/, /DNA FASTA/, /Protein FASTA/];
      const tile = await openDownload(user);
      for (const name of formats) {
        expect(tile.getByRole("button", { name })).toBeDisabled();
      }

      releaseLookup();

      await waitFor(() => {
        expect(tile.getByRole("button", { name: /Text/ })).toBeEnabled();
      });
      for (const name of formats) {
        expect(tile.getByRole("button", { name })).toBeEnabled();
      }
    });

    // Last in this block on purpose: it checks what the download tests above leave behind.
    it("leaves no file-save stub to the tests after it", () => {
      // `Reflect.get` reads each method off its object without the unbound reference the lint rule flags.
      expect(
        vi.isMockFunction(Reflect.get(HTMLAnchorElement.prototype, "click")),
      ).toBe(false);
      expect(vi.isMockFunction(Reflect.get(URL, "createObjectURL"))).toBe(false);
    });
  });

  describe("caching", () => {
    it("reads the result again for a re-run with the same output name, because its completed_time differs", async () => {
      let reads = 0;
      server.use(
        http.get(jsonUrl, () => {
          reads += 1;
          return HttpResponse.json(sample);
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      serveLookup();
      const { rerender } = renderView();
      await screen.findByRole("region", { name: "BLAST hits" });
      expect(reads).toBe(1);

      rerender(
        <BlastResultsView
          task={{ ...task, completed_time: "2026-11-25T11:00:00Z" }}
        />,
      );

      await waitFor(() => {
        expect(reads).toBe(2);
      });
    });

    it("does not read it again for the same job", async () => {
      let reads = 0;
      server.use(
        http.get(jsonUrl, () => {
          reads += 1;
          return HttpResponse.json(sample);
        }),
        http.get(metadataUrl, () => HttpResponse.json(metadataEmpty)),
      );
      serveLookup();
      const { rerender } = renderView();
      await screen.findByRole("region", { name: "BLAST hits" });

      rerender(<BlastResultsView task={{ ...task }} />);
      await settleBackgroundWork();

      expect(reads).toBe(1);
    });
  });

  describe("a job that records no output location", () => {
    it.each([
      ["output_path", { output_file: "b1" }],
      ["output_file", { output_path: "/u@bvbrc/home" }],
    ])("names the missing %s instead of showing an empty table", (missing, parameters) => {
      renderView({ ...task, parameters });

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(missing);
      expect(
        screen.queryByRole("status", { name: "Loading BLAST results" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "BLAST hits" }),
      ).not.toBeInTheDocument();
    });

    it("names both when neither is recorded", () => {
      renderView({ ...task, parameters: {} });

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("output_path");
      expect(alert).toHaveTextContent("output_file");
    });

    it("reads the location from the task's own fields too", async () => {
      serveResult();
      serveLookup();

      renderView({
        ...task,
        parameters: {},
        output_path: "/u@bvbrc/home",
        output_file: "b1",
      });

      expect(
        await screen.findByRole("region", { name: "BLAST hits" }),
      ).toBeInTheDocument();
    });
  });
});
