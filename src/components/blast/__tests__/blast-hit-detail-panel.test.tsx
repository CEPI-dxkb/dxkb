import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { formatEvalue } from "@/lib/number-format";
import type { BlastTableRow } from "../blast-hits-table";
import { BlastHitDetailPanel } from "../blast-hit-detail-panel";

const memberUrl = "/api/data/genome_feature";

function row(overrides: Partial<BlastTableRow> = {}): BlastTableRow {
  return {
    key: "q1\tfig|1033744.3.peg.357",
    queryId: "q1",
    subjectId: "fig|1033744.3.peg.357",
    isFeatureId: true,
    featureId: "1033744.3.CDS.357",
    genomeId: "1033744.3",
    genomeName: "Escherichia coli K-12",
    product: "DNA polymerase III subunit beta",
    gene: "dnaN",
    refseqLocusTag: "b3701",
    alignLength: 366,
    // Not the alignment length, so the panel showing one for the other is caught.
    subjectLength: 372,
    identityPercent: 98.75,
    queryCoverPercent: 100,
    subjectCoverPercent: 97.5,
    bitScore: 1297.72,
    evalue: 1.5e-30,
    isPending: false,
    ...overrides,
  };
}

const featureRecord = {
  patric_id: "fig|1033744.3.peg.357",
  feature_id: "1033744.3.CDS.357",
  genome_id: "1033744.3",
  genome_name: "Escherichia coli K-12 substr. MG1655",
  feature_type: "CDS",
  product: "DNA polymerase III subunit beta",
  gene: "dnaN",
  refseq_locus_tag: "b3701",
  accession: "NC_000913",
  na_length: 1101,
  aa_length: 366,
};

/** Answers every member read with `featureRecord`; returns the URLs received. */
function serveFeature() {
  const urls: URL[] = [];
  server.use(
    http.get(memberUrl, ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json({ row: featureRecord });
    }),
  );
  return urls;
}

function renderPanel({
  selectedHits = [row()],
  featureCount = selectedHits.length,
  onOpenAlignment = vi.fn(),
}: {
  selectedHits?: BlastTableRow[];
  featureCount?: number;
  onOpenAlignment?: (key: string) => void;
} = {}) {
  const Wrapper = createQueryClientWrapper();
  return {
    onOpenAlignment,
    ...render(
      <Wrapper>
        <BlastHitDetailPanel
          selectedHits={selectedHits}
          featureCount={featureCount}
          onOpenAlignment={onOpenAlignment}
        />
      </Wrapper>,
    ),
  };
}

/** The value cell of the labelled row inside the "BLAST hit" section. */
function hitValue(label: string): string | null {
  const cell = screen.getByRole("cell", { name: label });
  return cell.nextElementSibling?.textContent ?? null;
}

/** The value of the labelled row in the feature's sections (`DetailRow`s, a `dt` beside its `dd`). */
function featureValue(label: string): Element | null {
  return screen.getByText(label).closest("dt")?.nextElementSibling ?? null;
}

/** The pane's column, found from its title: the title's header is the column's first child. */
function paneColumn(title: string): HTMLElement {
  const column = screen.getByRole("heading", { name: title }).parentElement
    ?.parentElement;
  if (!column) throw new Error(`The pane for ${title} has no column`);
  return column;
}

function childElements(element: HTMLElement): HTMLElement[] {
  return Array.from(element.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
}

describe("BlastHitDetailPanel", () => {
  describe("one fig| hit", () => {
    it("shows the subject id as the title and the hit's values in a BLAST hit section", async () => {
      serveFeature();

      renderPanel();

      expect(
        screen.getByRole("heading", { name: "fig|1033744.3.peg.357" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "BLAST hit" }),
      ).toBeInTheDocument();
      expect(hitValue("Query")).toBe("q1");
      expect(hitValue("Subject")).toBe("fig|1033744.3.peg.357");
      expect(hitValue("Identity")).toBe("98.75%");
      expect(hitValue("Query cover")).toBe("100%");
      expect(hitValue("Subject cover")).toBe("97.5%");
      expect(hitValue("Alignment length")).toBe("366");
      expect(hitValue("Bit score")).toBe("1297.72");
      expect(hitValue("E value")).toBe(formatEvalue(1.5e-30));
      await screen.findByRole("button", { name: "Identifiers" });
    });

    it("reads the feature by its patric_id and shows the Genome, Identifiers and Sequences sections", async () => {
      const urls = serveFeature();

      renderPanel();

      expect(screen.getByText("Loading feature…")).toBeInTheDocument();
      for (const section of ["Genome", "Identifiers", "Sequences"]) {
        expect(
          await screen.findByRole("button", { name: section }),
        ).toBeInTheDocument();
      }
      expect(screen.queryByText("Loading feature…")).not.toBeInTheDocument();
      expect(urls).toHaveLength(1);
      expect(urls[0].searchParams.get("operation")).toBe("member");
      expect(urls[0].searchParams.get("id")).toBe("fig|1033744.3.peg.357");
      expect(urls[0].searchParams.get("idField")).toBe("patric_id");

      expect(
        screen.getByText("Escherichia coli K-12 substr. MG1655"),
      ).toBeInTheDocument();
      expect(featureValue("BRC ID")).toHaveTextContent(
        "fig|1033744.3.peg.357",
      );
      expect(featureValue("Length (NA)")).toHaveTextContent("1,101");
    });

    it("keeps the BLAST hit title once, because the feature panel brings no header of its own", async () => {
      serveFeature();

      renderPanel();

      await screen.findByRole("button", { name: "Sequences" });
      expect(
        screen.getAllByRole("heading", { name: "fig|1033744.3.peg.357" }),
      ).toHaveLength(1);
    });

    // jsdom has no layout, so this pins the structure that bounds every height; real scrolling is only
    // seen in a browser once the workspace mounts the panel.
    it("is a column of bounded parts, where the feature area is the one flex-1 box after the shrink-0 ones", async () => {
      serveFeature();

      renderPanel();

      await screen.findByRole("button", { name: "Sequences" });
      const column = paneColumn("fig|1033744.3.peg.357");
      expect(column).toHaveClass(
        "flex",
        "h-full",
        "min-h-0",
        "flex-col",
        "overflow-hidden",
      );
      const [header, hitSection, featureArea, ...rest] = childElements(column);
      expect(rest).toHaveLength(0);
      expect(header).toHaveClass("shrink-0");
      expect(hitSection).toHaveClass("shrink-0", "max-h-1/2", "overflow-auto");
      expect(
        within(hitSection).getByRole("button", { name: "BLAST hit" }),
      ).toBeInTheDocument();
      expect(
        within(hitSection).queryByRole("button", { name: "Sequences" }),
      ).not.toBeInTheDocument();
      expect(featureArea).toHaveClass("min-h-0", "flex-1", "overflow-hidden");
      expect(
        within(featureArea).getByRole("button", { name: "Sequences" }),
      ).toBeInTheDocument();
    });

    it("leaves the feature sections one vertical scroll area, InfoPanel's own, inside the feature area", async () => {
      serveFeature();

      const { container } = renderPanel();

      await screen.findByRole("button", { name: "Sequences" });
      const column = paneColumn("fig|1033744.3.peg.357");
      const [, , featureArea] = childElements(column);
      // The whole render, so a scroll area wrapped around the column counts too.
      const scrollAreas = container.querySelectorAll(".overflow-y-auto");
      expect(scrollAreas).toHaveLength(1);
      expect(featureArea.contains(scrollAreas[0])).toBe(true);
      expect(
        within(scrollAreas[0] as HTMLElement).getByRole("button", {
          name: "Sequences",
        }),
      ).toBeInTheDocument();
    });

    it("says so when the Data API has no record for the id, in a padded paragraph in the feature area under the hit section", async () => {
      server.use(http.get(memberUrl, () => HttpResponse.json({ row: null })));

      renderPanel();

      const note = await screen.findByText(
        "No BV-BRC feature record matches fig|1033744.3.peg.357.",
      );
      expect(hitValue("Query")).toBe("q1");
      const column = paneColumn("fig|1033744.3.peg.357");
      expect(note.tagName).toBe("P");
      expect(note).toHaveClass("p-3");
      // Nothing in it takes focus, so it is not a scroll area of its own.
      expect(note).not.toHaveClass("overflow-y-auto");
      expect(note.parentElement).toBe(childElements(column)[2]);
      expect(column.querySelector(".h-full")).toBeNull();
    });

    // The hit section is capped at half the pane and scrolls by itself, so the one action it holds sits
    // first, directly under the section toggle, where no scrolling of that small box is needed to reach it.
    it("puts View alignment first in the BLAST hit section, directly under its toggle and above the hit's values", async () => {
      serveFeature();

      renderPanel();

      const toggle = screen.getByRole("button", { name: "BLAST hit" });
      const viewAlignment = screen.getByRole("button", {
        name: "View alignment",
      });
      const firstValue = screen.getByRole("cell", { name: "Query" });
      const underToggle = toggle.parentElement?.nextElementSibling;
      expect(underToggle).toContainElement(viewAlignment);
      expect(
        viewAlignment.compareDocumentPosition(firstValue) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(underToggle).not.toContainElement(firstValue);
      await screen.findByRole("button", { name: "Sequences" });
    });

    it("opens the alignment of the selected hit with View alignment", async () => {
      serveFeature();
      const user = userEvent.setup();
      const { onOpenAlignment } = renderPanel();

      await user.click(screen.getByRole("button", { name: "View alignment" }));

      expect(onOpenAlignment).toHaveBeenCalledTimes(1);
      expect(onOpenAlignment).toHaveBeenCalledWith("q1\tfig|1033744.3.peg.357");
      await screen.findByRole("button", { name: "Sequences" });
    });
  });

  describe("a subject that is not a BV-BRC feature", () => {
    it("explains in a padded paragraph in the feature area that there is no feature record, and sends no request", async () => {
      const urls = serveFeature();
      const custom = row({
        key: "q1\tWP_000001.1",
        subjectId: "WP_000001.1",
        isFeatureId: false,
        featureId: null,
        genomeId: null,
      });

      renderPanel({ selectedHits: [custom], featureCount: 0 });

      const sentence = screen.getByText(
        "This subject is not a BV-BRC feature (custom database), so there is no feature record to show.",
      );
      expect(hitValue("Query")).toBe("q1");
      expect(screen.queryByText("Loading feature…")).not.toBeInTheDocument();
      // The title is the pane column's heading, so finding the column checks it.
      const column = paneColumn("WP_000001.1");
      expect(sentence.tagName).toBe("P");
      expect(sentence).toHaveClass("p-3");
      expect(sentence).not.toHaveClass("h-full");
      // Nothing in it takes focus, so it is not a scroll area of its own.
      expect(sentence).not.toHaveClass("overflow-y-auto");
      const featureArea = childElements(column)[2];
      expect(featureArea).toHaveClass("min-h-0", "flex-1");
      expect(sentence.parentElement).toBe(featureArea);
      expect(column.querySelector(".h-full")).toBeNull();
      await act(async () => {
        await settleBackgroundWork();
      });
      expect(urls).toHaveLength(0);
    });
  });

  describe("when the feature cannot be read", () => {
    function failOnce() {
      let calls = 0;
      server.use(
        http.get(memberUrl, () => {
          calls += 1;
          return calls === 1
            ? HttpResponse.json(
                {
                  error: "The Data API did not respond.",
                  code: "upstream_timeout",
                },
                { status: 502 },
              )
            : HttpResponse.json({ row: featureRecord });
        }),
      );
    }

    it("shows the gateway's message in a destructive alert with Retry, and keeps the hit section", async () => {
      failOnce();

      renderPanel();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not load the feature");
      expect(alert).toHaveTextContent("The Data API did not respond.");
      expect(
        within(alert).getByRole("button", { name: "Retry" }),
      ).toBeInTheDocument();
      expect(hitValue("Query")).toBe("q1");
      expect(hitValue("E value")).toBe(formatEvalue(1.5e-30));
      expect(
        screen.getByRole("button", { name: "View alignment" }),
      ).toBeInTheDocument();
    });

    it("loads the feature when Retry is pressed", async () => {
      failOnce();
      const user = userEvent.setup();
      renderPanel();

      await user.click(
        await within(await screen.findByRole("alert")).findByRole("button", {
          name: "Retry",
        }),
      );

      expect(
        await screen.findByRole("button", { name: "Sequences" }),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });
    });
  });

  describe("several hits", () => {
    it("counts the hits and their features and reads nothing", async () => {
      const urls = serveFeature();
      const second = row({
        key: "q2\tfig|1033744.3.peg.357",
        queryId: "q2",
      });

      renderPanel({ selectedHits: [row(), second], featureCount: 1 });

      expect(screen.getByText("2 hits selected (1 feature)")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "View alignment" }),
      ).not.toBeInTheDocument();
      await act(async () => {
        await settleBackgroundWork();
      });
      expect(urls).toHaveLength(0);
    });

    it("puts its hint in a padded paragraph under the title, with no full-height box", () => {
      renderPanel({
        selectedHits: [row(), row({ key: "q2\tfig|1033744.3.peg.357" })],
        featureCount: 1,
      });

      const hint = screen.getByText("Select a single hit to view its details.");
      const column = paneColumn("2 hits selected (1 feature)");
      expect(hint.tagName).toBe("P");
      expect(hint).toHaveClass("p-3");
      expect(childElements(column)).toHaveLength(2);
      expect(hint.parentElement).toBe(column);
      expect(column.querySelector(".h-full")).toBeNull();
    });

    it.each([
      [2, "3 hits selected (2 features)"],
      [0, "3 hits selected (0 features)"],
    ])("pluralizes %i features", (featureCount, title) => {
      renderPanel({
        selectedHits: [
          row(),
          row({ key: "q1\tfig|1.1.peg.2", subjectId: "fig|1.1.peg.2" }),
          row({ key: "q1\tWP_000001.1", subjectId: "WP_000001.1" }),
        ],
        featureCount,
      });

      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    });
  });

  describe("many hits", () => {
    it("groups thousands in the hit and feature counts", () => {
      renderPanel({
        selectedHits: Array.from({ length: 1_000 }, (_, index) =>
          row({ key: `q1\tfig|1.1.peg.${String(index)}` }),
        ),
        featureCount: 1_200,
      });

      expect(
        screen.getByRole("heading", {
          name: "1,000 hits selected (1,200 features)",
        }),
      ).toBeInTheDocument();
    });
  });

  describe("no hit selected", () => {
    it("is safe for an empty selection: it says to select a hit and reads nothing", async () => {
      const urls = serveFeature();

      renderPanel({ selectedHits: [], featureCount: 0 });

      expect(screen.getByText("Select a hit to view details")).toBeInTheDocument();
      expect(screen.queryByRole("heading")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "View alignment" }),
      ).not.toBeInTheDocument();
      await act(async () => {
        await settleBackgroundWork();
      });
      expect(urls).toHaveLength(0);
    });
  });
});
