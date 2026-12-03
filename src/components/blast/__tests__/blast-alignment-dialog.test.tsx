import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  formatAlignment,
  parseBlastOutput,
} from "@/lib/blast/parse-blast-output";
import type { BlastHit, BlastHsp } from "@/lib/blast/types";
import sample from "@/lib/blast/__tests__/fixtures/blast-out.sample.json";
import { BlastAlignmentDialog } from "../blast-alignment-dialog";

function sampleHit(): BlastHit {
  return parseBlastOutput(sample, null).hits[0];
}

function hsp(overrides: Partial<BlastHsp> = {}): BlastHsp {
  return {
    num: 1,
    bitScore: 50.5,
    score: 120,
    evalue: 1e-10,
    identity: 8,
    positive: 9,
    gaps: 1,
    alignLength: 10,
    queryFrom: 1,
    queryTo: 10,
    hitFrom: 5,
    hitTo: 14,
    qseq: "MKTAYIAKQR",
    hseq: "MKTAYIAK-R",
    midline: "MKTAYIAK R",
    ...overrides,
  };
}

describe("BlastAlignmentDialog", () => {
  it("shows no dialog without a hit", () => {
    render(<BlastAlignmentDialog hit={null} onClose={vi.fn()} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("names the query and the subject, and shows the alignment exactly as formatAlignment writes it", () => {
    const hit = sampleHit();

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", {
      name: `Alignment of ${hit.queryId} to ${hit.subjectId}`,
    });
    const alignment = within(dialog).getByRole("region", {
      name: "Alignment, HSP 1",
    });
    expect(alignment.textContent).toBe(formatAlignment(hit.hsps[0]));
  });

  it("shows the alignment of every HSP, each in its own scrollable region", () => {
    const hsps = [
      hsp({ num: 1 }),
      hsp({ num: 2, queryFrom: 40, queryTo: 49, hitFrom: 200, hitTo: 209, bitScore: 30 }),
      hsp({ num: 3, qseq: "WWWW", hseq: "WWWW", midline: "WWWW", queryTo: 4, hitTo: 8 }),
    ];
    const hit: BlastHit = { ...sampleHit(), hsps };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    hsps.forEach((entry, index) => {
      const region = within(dialog).getByRole("region", {
        name: `Alignment, HSP ${String(index + 1)}`,
      });
      expect(region.textContent).toBe(formatAlignment(entry));
      expect(region).toHaveAttribute("tabindex", "0");
    });
    expect(
      within(dialog).getByRole("heading", { name: "HSP 2 of 3" }),
    ).toBeInTheDocument();
  });

  it("states each HSP's score, E value, identity, gaps and coordinates", () => {
    const hit: BlastHit = { ...sampleHit(), hsps: [hsp()] };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Score 50\.5 bits/)).toBeInTheDocument();
    expect(within(dialog).getByText(/E value 1\.00e-10/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Identity 8\/10 \(80%\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Positives 9\/10/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Gaps 1\/10/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Query 1-10/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Subject 5-14/)).toBeInTheDocument();
  });

  it("rounds each percentage to one decimal", () => {
    const hit: BlastHit = {
      ...sampleHit(),
      hsps: [hsp({ identity: 2, positive: 1, gaps: 0, alignLength: 3 })],
    };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    const summary = within(screen.getByRole("dialog")).getByText(/Identity/);
    expect(summary).toHaveTextContent("Identity 2/3 (66.7%)");
    expect(summary).toHaveTextContent("Positives 1/3 (33.3%)");
    expect(summary).toHaveTextContent("Gaps 0/3 (0%)");
  });

  it("shows only the counts, not a percentage, for an alignment with no length", () => {
    const hit: BlastHit = {
      ...sampleHit(),
      hsps: [hsp({ identity: 0, positive: 0, gaps: 0, alignLength: 0 })],
    };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    const summary = within(screen.getByRole("dialog")).getByText(/Identity/);
    expect(summary).toHaveTextContent("Identity 0/0 · Positives 0/0 · Gaps 0/0");
    expect(summary).not.toHaveTextContent("NaN");
    expect(summary).not.toHaveTextContent("%");
  });

  it("describes the dialog with the query and subject lengths", () => {
    const hit: BlastHit = {
      ...sampleHit(),
      queryLength: 123,
      subjectLength: 4567,
      hsps: [hsp()],
    };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "Query length 123, subject length 4567.",
    );
  });

  it("leaves out positives for a program that does not report them", () => {
    const hit: BlastHit = { ...sampleHit(), hsps: [hsp({ positive: null })] };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    expect(screen.queryByText(/Positives/)).not.toBeInTheDocument();
  });

  it("says so when a hit has no alignment to show", () => {
    const hit: BlastHit = { ...sampleHit(), hsps: [] };

    render(<BlastAlignmentDialog hit={hit} onClose={vi.fn()} />);

    expect(
      within(screen.getByRole("dialog")).getByText(
        "BLAST wrote no alignment for this hit.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the closed hit's alignment drawn while the dialog's exit animation plays", async () => {
    // jsdom runs no animations, so Base UI would unmount at once; an exit animation that has not finished holds the
    // closing dialog in the document, as a browser does while it fades out.
    const exitAnimation = {
      finished: new Promise<never>(() => undefined),
      playState: "running",
      pending: false,
      effect: { getTiming: () => ({ duration: 150, iterations: 1 }) },
    };
    Object.defineProperty(HTMLElement.prototype, "getAnimations", {
      configurable: true,
      value: () => [exitAnimation],
    });
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
    });
    const hit = sampleHit();
    const { rerender } = render(
      <BlastAlignmentDialog hit={hit} onClose={vi.fn()} />,
    );
    const title = `Alignment of ${hit.queryId} to ${hit.subjectId}`;
    expect(screen.getByText(title)).toBeInTheDocument();

    rerender(<BlastAlignmentDialog hit={null} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(
        document.querySelector("[data-ending-style], [data-closed]"),
      ).not.toBeNull();
    });
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(
      screen.getByRole("region", { hidden: true, name: "Alignment, HSP 1" })
        .textContent,
    ).toBe(formatAlignment(hit.hsps[0]));
  });

  it("asks to close from its Close button and from Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<BlastAlignmentDialog hit={sampleHit()} onClose={onClose} />);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
