import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { DeltaBoxPlotSection } from "../delta-box-plot-section";
import { focusWithKeyboard, readyBranch } from "./results-test-data";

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

/** An energy row is there, but there are no quartiles and no samples to draw a box from. */
function withoutQuartiles(row: BranchMutationRow): BranchMutationRow {
  return { ...row, box: null, boxSource: null, deltas: [] };
}

/** The frequency row's energy row was for another mutation, so it was dropped. */
function withMismatch(row: BranchMutationRow): BranchMutationRow {
  return {
    ...withoutEnergy(row),
    joinMismatch: `Energy row ${String(row.rank)} is at position 99, but frequency rank ${String(row.rank)} is at position ${String(row.position)}.`,
  };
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

  it("keeps focus on the button when the section collapses while focus is on a box inside it", async () => {
    renderSection();
    const chart = await screen.findByRole("group", { name: chartName });
    const box = within(chart).getAllByRole("graphics-symbol")[3];
    focusWithKeyboard(box);
    expect(box).toHaveFocus();

    // A click that does not move focus to the button, as in Safari.
    fireEvent.click(trigger());

    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).toHaveFocus();
  });

  it("keeps focus on the button when it is the keyboard that collapses and expands the section", async () => {
    const { user } = renderSection();

    await user.tab();
    expect(trigger()).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).toHaveFocus();

    await user.keyboard(" ");
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(trigger()).toHaveFocus();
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

  const recomputedTail =
    "recomputed from the per-model samples, because the energy summary has no Q1 and Q3 for them. The samples are rounded to 3 decimals, so a recomputed value can differ from the tool's by about 0.001 REU.";

  it("says all quartiles are recomputed when every drawn box is, as for a run that predates the summary's Q1 and Q3", () => {
    renderSection();

    expect(screen.getByRole("note")).toHaveTextContent(
      `All quartiles are ${recomputedTail}`,
    );
  });

  it("says how many of the drawn boxes are recomputed when some come from the summary", () => {
    renderSection({
      result: withRows(esm, (row) =>
        row.rank <= 3 ? { ...row, boxSource: "summary" } : row,
      ),
    });

    expect(screen.getByRole("note")).toHaveTextContent(
      `The quartiles of 17 of the 20 drawn mutations are ${recomputedTail}`,
    );
  });

  it("counts only the drawn boxes, so a mutation with no energy data does not turn 'all' into 'some'", () => {
    renderSection({
      result: withRows(esm, (row) => (row.rank > 15 ? withoutEnergy(row) : row)),
    });

    expect(screen.getByRole("note")).toHaveTextContent(
      `All quartiles are ${recomputedTail}`,
    );
    expect(screen.getByRole("note")).not.toHaveTextContent("Some quartiles");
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

  it("says a mutation with an energy row but no box has no quartiles to draw, not that it has no energy data", () => {
    renderSection({
      result: withRows(esm, (row) =>
        row.rank === 5 || row.rank === 6 ? withoutQuartiles(row) : row,
      ),
    });

    expect(
      screen.getByText("2 mutations have no quartiles to draw and are not drawn."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no energy data/)).toBeNull();
  });

  it("says '1 mutation has no quartiles to draw' for a single one", () => {
    renderSection({
      result: withRows(esm, (row) => (row.rank === 5 ? withoutQuartiles(row) : row)),
    });

    expect(
      screen.getByText("1 mutation has no quartiles to draw and is not drawn."),
    ).toBeInTheDocument();
  });

  it("says the energy row did not match for a mutation whose energy row was for another mutation", () => {
    const { unmount } = renderSection({
      result: withRows(esm, (row) => (row.rank === 5 ? withMismatch(row) : row)),
    });
    expect(
      screen.getByText(
        "1 mutation has an energy row that did not match and is not drawn.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no energy data/)).toBeNull();
    unmount();

    renderSection({
      result: withRows(esm, (row) =>
        row.rank === 5 || row.rank === 6 ? withMismatch(row) : row,
      ),
    });
    expect(
      screen.getByText(
        "2 mutations have energy rows that did not match and are not drawn.",
      ),
    ).toBeInTheDocument();
  });

  it("gives one sentence per reason when the undrawn mutations differ", () => {
    renderSection({
      result: withRows(esm, (row) => {
        if (row.rank === 3) return withoutEnergy(row);
        if (row.rank === 4) return withMismatch(row);
        if (row.rank === 5 || row.rank === 6) return withoutQuartiles(row);
        return row;
      }),
    });

    expect(
      screen.getByText(
        "1 mutation has no energy data and is not drawn. 1 mutation has an energy row that did not match and is not drawn. 2 mutations have no quartiles to draw and are not drawn.",
      ),
    ).toBeInTheDocument();
  });

  it("names the reason, not missing energy data, when no mutation has a box to draw", () => {
    renderSection({ result: withRows(esm, withoutQuartiles) });

    expect(
      screen.getByText(
        "20 mutations have no quartiles to draw and are not drawn. There is no distribution to draw.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no energy data/)).toBeNull();
    expect(screen.queryByRole("group", { name: chartName })).toBeNull();
  });

  it("says the energy rows did not match when none of the mutations has one that did", () => {
    renderSection({ result: withRows(esm, withMismatch) });

    expect(
      screen.getByText(
        "20 mutations have energy rows that did not match and are not drawn. There is no distribution to draw.",
      ),
    ).toBeInTheDocument();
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

  it("says 'the only mutation' rather than 'none of the 1 mutations' when the lone mutation has no energy data", () => {
    renderSection({
      result: { ...esm, rows: esm.rows.slice(0, 1).map(withoutEnergy) },
    });

    expect(
      screen.getByText(
        "The only mutation has no energy data, so there is no distribution to draw.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/None of the/)).toBeNull();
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
