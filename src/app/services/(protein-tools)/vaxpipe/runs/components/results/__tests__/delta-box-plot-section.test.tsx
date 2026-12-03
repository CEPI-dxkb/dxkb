import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { DeltaBoxPlotSection } from "../delta-box-plot-section";
import { readyBranch } from "./results-test-data";

const esm = readyBranch("esm");
const signSentence =
  "Negative = design scored lower (more stable) than the relaxed wild type.";
const chartName = "ΔREU distribution by mutation, ESM";

function renderSection(
  options: { result?: BranchResult; selectedRank?: number | null } = {},
) {
  const onSelect = vi.fn();
  const view = render(
    <DeltaBoxPlotSection
      result={options.result ?? esm}
      selectedRank={options.selectedRank ?? null}
      onSelect={onSelect}
    />,
  );
  return { ...view, onSelect, user: userEvent.setup() };
}

/** `branch` with its rows changed by `change`, which is given each row. */
function withRows(
  branch: BranchResult,
  change: (row: BranchMutationRow) => BranchMutationRow,
  overrides: Partial<BranchResult> = {},
): BranchResult {
  return { ...branch, rows: branch.rows.map(change), ...overrides };
}

function withoutEnergy(row: BranchMutationRow): BranchMutationRow {
  return { ...row, energy: null, box: null, boxSource: null, deltas: [] };
}

function trigger() {
  return screen.getByRole("button", { name: "ΔREU distribution by mutation" });
}

describe("DeltaBoxPlotSection", () => {
  it("is a heading whose button opens and closes the chart, open to start with", async () => {
    const { user } = renderSection();

    expect(
      screen.getByRole("heading", {
        level: 4,
        name: "ΔREU distribution by mutation",
      }),
    ).toContainElement(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByRole("group", { name: chartName })).toBeVisible();

    await user.click(trigger());

    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("group", { name: chartName })).toBeNull();

    await user.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByRole("group", { name: chartName })).toBeVisible();
  });

  it("explains the sign next to the heading, and keeps doing so while collapsed", async () => {
    const { user } = renderSection();

    expect(screen.getByText(signSentence, { exact: false })).toBeVisible();

    await user.click(trigger());
    expect(screen.getByText(signSentence, { exact: false })).toBeVisible();
  });

  it("gives the median n across the rows, not the first row's", () => {
    const counts = [5, 20, 20, 30, 20];
    const result = withRows(esm, (row) =>
      row.energy === null
        ? row
        : {
            ...row,
            energy: {
              ...row.energy,
              n: counts[(row.rank - 1) % counts.length],
            },
          },
    );
    renderSection({ result });

    expect(
      screen.getByText(/over a median of 20 models per mutation/),
    ).toBeInTheDocument();
  });

  it("leaves out the model count when no row has energy data", () => {
    renderSection({ result: withRows(esm, withoutEnergy) });

    expect(screen.queryByText(/a median of/)).toBeNull();
    expect(screen.getByText(signSentence, { exact: false })).toBeInTheDocument();
  });

  it("shows an amber note when the quartiles were recomputed, and none otherwise", () => {
    const { unmount } = renderSection();

    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(/recomputed from the per-model samples/);
    expect(note.dataset.slot).toBe("alert");
    expect(note.className).toContain("border-warning");
    unmount();

    renderSection({
      result: withRows(esm, (row) => ({ ...row, boxSource: "summary" }), {
        quartilesRecomputed: false,
      }),
    });
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("counts the mutations that have no energy data, and says they are not drawn", () => {
    const result = withRows(esm, (row) =>
      row.rank === 5 || row.rank === 6 ? withoutEnergy(row) : row,
    );
    renderSection({ result });

    expect(
      screen.getByText("2 mutations have no energy data and are not drawn."),
    ).toBeInTheDocument();
  });

  it("says '1 mutation has' for a single one, and says nothing when every mutation has data", () => {
    const { unmount } = renderSection({
      result: withRows(esm, (row) => (row.rank === 5 ? withoutEnergy(row) : row)),
    });
    expect(
      screen.getByText("1 mutation has no energy data and is not drawn."),
    ).toBeInTheDocument();
    unmount();

    renderSection();
    expect(screen.queryByText(/no energy data/)).toBeNull();
  });

  it("draws no chart when no mutation has energy data, and says why", () => {
    renderSection({ result: withRows(esm, withoutEnergy) });

    expect(
      screen.getByText(
        "None of the 20 mutations has energy data, so there is no distribution to draw.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: chartName })).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("captions the chart: whiskers are the minimum and maximum, not Tukey's, and what the dashed line is", async () => {
    renderSection();

    await screen.findByRole("group", { name: chartName });
    const caption = screen.getByText(/whiskers/i, { selector: "p" });
    expect(caption).toHaveTextContent(/minimum and maximum/);
    expect(caption).toHaveTextContent(/not Tukey/i);
    expect(caption).toHaveTextContent(/dashed line/i);
  });

  it("draws the chart of the branch's rows with the selection it is given", async () => {
    renderSection({ selectedRank: 3 });

    const chart = await screen.findByRole("group", { name: chartName });
    const marks = within(chart).getAllByRole("graphics-symbol");
    expect(marks).toHaveLength(20);
    expect(marks[2]).toHaveAccessibleName(/, selected$/);
  });

  it("hands a box's pick to onSelect", async () => {
    const { onSelect, user } = renderSection();

    const chart = await screen.findByRole("group", { name: chartName });
    await user.click(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 7,/ }),
    );

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(7);
  });
});
