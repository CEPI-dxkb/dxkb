import { render, screen, within } from "@testing-library/react";

import { formatDate } from "@/lib/services/workspace/helpers";
import type {
  BranchMutationRow,
  ResultsManifest,
} from "@/lib/vaxpipe/results/types";

import { deliveredSnapshot, runId } from "../../__tests__/run-test-data";
import { RunFactsCard } from "../run-facts-card";
import type { SelectedMutation } from "../results-selection";
import { manifestOf } from "./results-test-data";

const run = deliveredSnapshot({
  workflowName: "vaxpipe",
  sample: "run-sample",
  createdAt: "2026-12-02T10:00:00Z",
  completedAt: "2026-12-02T10:07:00Z",
}).run;

const selectedRow: BranchMutationRow = {
  rank: 3,
  position: 4,
  wildType: "I",
  mutation: "K",
  label: "I4K",
  count: 50,
  energy: {
    mutationIndex: 3,
    mutation: "4A_LYS",
    n: 20,
    deltaMin: 1,
    deltaQ1: 2,
    deltaMedian: -1.797,
    deltaQ3: 3,
    deltaMax: 4,
    deltaMean: 2,
    deltaSd: 2.349,
    lowestDesign: 1,
    lowestControl: 1,
    lowestDelta: 1,
  },
  box: { lo: 1, q1: 2, med: -1.797, q3: 3, hi: 4, n: 20 },
  boxSource: "summary",
  deltas: [],
  joinMismatch: null,
};

function renderCard(
  manifest: ResultsManifest = manifestOf(["esm", "pmpnn"]),
  selected: SelectedMutation | null = null,
) {
  render(<RunFactsCard run={run} manifest={manifest} selected={selected} />);
}

/** The text of a labelled fact in the card's definition list. */
function fact(label: string): string {
  const term = screen.getByText(label, { selector: "dt" });
  return term.nextElementSibling?.textContent ?? "";
}

describe("RunFactsCard", () => {
  it("lists the sample, the workflow, the branches' labels and the chain", () => {
    renderCard();

    expect(fact("Sample")).toBe("sample-a");
    expect(fact("Workflow")).toBe("vaxpipe");
    expect(fact("Design branches")).toBe("ESM, ProteinMPNN");
    expect(fact("Chain")).toBe("A");
  });

  it("falls back to the run's sample when the manifest has none", () => {
    renderCard(manifestOf(["esm"], { sample: null }));

    expect(fact("Sample")).toBe("run-sample");
  });

  it("shows the submission id with a copy button", () => {
    renderCard();

    expect(fact("Submission")).toContain(runId);
    expect(
      screen.getByRole("button", { name: "Copy submission id" }),
    ).toBeInTheDocument();
  });

  it("shows when the run was submitted and completed, in the run header's date format", () => {
    renderCard();

    expect(fact("Submitted")).toBe(formatDate("2026-12-02T10:00:00Z"));
    expect(fact("Completed")).toBe(formatDate("2026-12-02T10:07:00Z"));
  });

  it("shows a dash for a time GoWe did not report", () => {
    render(
      <RunFactsCard
        run={{ ...run, createdAt: null, completedAt: null }}
        manifest={manifestOf()}
        selected={null}
      />,
    );

    expect(fact("Submitted")).toBe("—");
    expect(fact("Completed")).toBe("—");
  });

  it("lists the scalar parameters, without repeating the facts above", () => {
    renderCard(
      manifestOf(["esm"], {
        parameters: [
          { label: "Sample", value: "sample-a" },
          { label: "Chain", value: "A" },
          { label: "Variants", value: "esm" },
          { label: "Nstruct", value: "20" },
          { label: "Mutation list mode", value: "top_n" },
        ],
      }),
    );

    const parameters = screen.getByRole("group", { name: "Parameters" });
    expect(
      within(parameters)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Nstruct", "Mutation list mode"]);
    expect(within(parameters).getByText("top_n")).toBeInTheDocument();
  });

  it("has no parameter list when there are no parameters to show", () => {
    renderCard(manifestOf(["esm"], { parameters: [] }));

    expect(screen.queryByRole("group", { name: "Parameters" })).toBeNull();
  });

  it("shows nothing about a mutation until one is selected", () => {
    renderCard();

    expect(screen.queryByRole("group", { name: "Selected mutation" })).toBeNull();
  });

  it("shows the selected mutation's label, branch, count, median ΔREU, SD and n", () => {
    renderCard(manifestOf(), { branch: "esm", row: selectedRow });

    const group = screen.getByRole("group", { name: "Selected mutation" });
    const values = Object.fromEntries(
      within(group)
        .getAllByRole("term")
        .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
    );
    expect(values).toEqual({
      Mutation: "I4K",
      Branch: "ESM",
      Count: "50",
      "Median ΔREU": "−1.80",
      "SD ΔREU": "2.35",
      n: "20",
    });
  });

  it("shows the energy row's own median for a mutation that has no box, as the table does", () => {
    renderCard(manifestOf(), {
      branch: "esm",
      row: { ...selectedRow, box: null, boxSource: null },
    });

    const group = screen.getByRole("group", { name: "Selected mutation" });
    expect(within(group).getByText("Median ΔREU").nextElementSibling).toHaveTextContent(
      "−1.80",
    );
    expect(within(group).getByText("SD ΔREU").nextElementSibling).toHaveTextContent(
      "2.35",
    );
  });

  it("shows dashes for the energy figures of a mutation without an energy row", () => {
    renderCard(manifestOf(), {
      branch: "pmpnn",
      row: { ...selectedRow, energy: null, box: null, boxSource: null },
    });

    const group = screen.getByRole("group", { name: "Selected mutation" });
    const medianTerm = within(group).getByText("Median ΔREU");
    expect(medianTerm.nextElementSibling).toHaveTextContent("—");
    expect(within(group).getByText("SD ΔREU").nextElementSibling).toHaveTextContent(
      "—",
    );
    expect(within(group).getByText("n").nextElementSibling).toHaveTextContent("—");
    expect(within(group).getByText("Branch").nextElementSibling).toHaveTextContent(
      "ProteinMPNN",
    );
  });
});
