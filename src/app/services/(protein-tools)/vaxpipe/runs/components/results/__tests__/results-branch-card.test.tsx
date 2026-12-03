import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";

import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { ResultsBranchCard } from "../results-branch-card";
import type { ResultsSelection } from "../results-selection";
import {
  branchWithoutRows,
  chartTooltip,
  findChartTooltip,
  focusWithKeyboard,
  readyBranch,
} from "./results-test-data";

interface HarnessProps {
  branches: BranchResult[];
  initial?: ResultsSelection | null;
  onSelect?: (selection: ResultsSelection | null) => void;
  /** Told the held selection after every change: what the section would hand to Run facts. */
  track?: (selection: ResultsSelection | null) => void;
}

/** Holds the selection the way `ResultsSection` does. */
function Harness({ branches, initial = null, onSelect, track }: HarnessProps) {
  const [selected, setSelected] = useState<ResultsSelection | null>(initial);
  useEffect(() => {
    track?.(selected);
  }, [selected, track]);
  return (
    <ResultsBranchCard
      branches={branches}
      selected={selected}
      onSelect={(next) => {
        onSelect?.(next);
        setSelected(next);
      }}
    />
  );
}

function renderCard(props: HarnessProps) {
  return {
    ...render(<Harness {...props} />),
    user: userEvent.setup(),
  };
}

function bodyRows(table: HTMLElement): HTMLElement[] {
  return within(table)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("columnheader").length === 0);
}

const esm = readyBranch("esm");
const pmpnn = readyBranch("pmpnn");
const esmTable = () => screen.getByRole("table", { name: "Top mutations, ESM" });

/** A copy of `branch` whose `rank`'s row is changed by `change`. */
function withRow(
  branch: BranchResult,
  rank: number,
  change: Partial<BranchMutationRow>,
): BranchResult {
  return {
    ...branch,
    rows: branch.rows.map((row) =>
      row.rank === rank ? { ...row, ...change } : row,
    ),
  };
}

describe("ResultsBranchCard — tabs", () => {
  it("has one tab per branch that has rows, in the given order", () => {
    renderCard({
      branches: [
        pmpnn,
        branchWithoutRows("esm", "fetch-error", "samples store is down"),
        readyBranch("indes"),
      ],
    });

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "ProteinMPNN",
      "Interface design",
    ]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tablist").dataset.variant).toBe("line");
  });

  it("renders nothing while no branch has rows", () => {
    const { container } = renderCard({
      branches: [
        branchWithoutRows("esm", "loading"),
        branchWithoutRows("pmpnn", "not-produced", "ProteinMPNN did not deliver."),
      ],
    });

    expect(container).toBeEmptyDOMElement();
  });

  it("shows the active branch's rows only, and the other's after a tab change", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });
    expect(
      within(esmTable()).getByRole("button", { name: "N2K" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Top mutations, ProteinMPNN" })).toBeNull();

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    const table = screen.getByRole("table", { name: "Top mutations, ProteinMPNN" });
    expect(within(table).getByRole("button", { name: "N2S" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Top mutations, ESM" })).toBeNull();
    expect(screen.getByRole("tab", { name: "ProteinMPNN" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("clears the selection when the active tab changes", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({
      branches: [esm, pmpnn],
      initial: { branch: "esm", rank: 3 },
      onSelect,
    });
    expect(bodyRows(esmTable())[2]).toHaveAttribute("data-state", "selected");

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));
    expect(onSelect).toHaveBeenLastCalledWith(null);

    await user.click(screen.getByRole("tab", { name: "ESM" }));
    expect(
      bodyRows(esmTable()).some((row) => row.hasAttribute("data-state")),
    ).toBe(false);
  });

  it("clears the pick when the branch it belongs to loses its rows and the card falls back, so the pick cannot return when that branch recovers", async () => {
    const onSelect = vi.fn();
    const track = vi.fn();
    const { user, rerender } = renderCard({
      branches: [esm, pmpnn],
      onSelect,
      track,
    });
    await user.click(within(esmTable()).getByRole("button", { name: "G3K" }));
    expect(track).toHaveBeenLastCalledWith({ branch: "esm", rank: 2 });

    rerender(
      <Harness
        branches={[branchWithoutRows("esm", "loading"), pmpnn]}
        onSelect={onSelect}
        track={track}
      />,
    );

    expect(
      screen.getByRole("table", { name: "Top mutations, ProteinMPNN" }),
    ).toBeInTheDocument();
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(track).toHaveBeenLastCalledWith(null);

    // ESM recovers: the card stays on ProteinMPNN, and the old pick is gone.
    rerender(<Harness branches={[esm, pmpnn]} onSelect={onSelect} track={track} />);

    expect(
      screen.getByRole("table", { name: "Top mutations, ProteinMPNN" }),
    ).toBeInTheDocument();
    expect(track).toHaveBeenLastCalledWith(null);
  });

  it("keeps the pick of the branch that is shown when another branch loses its rows", async () => {
    const onSelect = vi.fn();
    const track = vi.fn();
    const { user, rerender } = renderCard({
      branches: [esm, pmpnn],
      onSelect,
      track,
    });
    await user.click(within(esmTable()).getByRole("button", { name: "G3K" }));
    onSelect.mockClear();

    rerender(
      <Harness
        branches={[esm, branchWithoutRows("pmpnn", "loading")]}
        onSelect={onSelect}
        track={track}
      />,
    );

    expect(onSelect).not.toHaveBeenCalled();
    expect(track).toHaveBeenLastCalledWith({ branch: "esm", rank: 2 });
  });

  it("falls back to the first branch with rows when the active one loses its rows", () => {
    const { rerender } = render(
      <ResultsBranchCard branches={[esm, pmpnn]} selected={null} onSelect={vi.fn()} />,
    );
    expect(esmTable()).toBeInTheDocument();

    rerender(
      <ResultsBranchCard
        branches={[branchWithoutRows("esm", "loading"), pmpnn]}
        selected={null}
        onSelect={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("table", { name: "Top mutations, ProteinMPNN" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });
});

describe("ResultsBranchCard — a branch with no mutations", () => {
  it("says so instead of drawing an empty table and chart", () => {
    renderCard({ branches: [{ ...esm, rows: [] }] });

    expect(screen.getByText("ESM reported no mutations.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("group", { name: /Mutation frequency/ })).toBeNull();
  });
});

describe("ResultsBranchCard — the top-12 table", () => {
  it("shows 12 rows of the branch's 20 with the cap in the caption", () => {
    renderCard({ branches: [esm] });

    expect(esm.rows).toHaveLength(20);
    expect(bodyRows(esmTable())).toHaveLength(12);
    expect(screen.getByText("Showing the top 12 of 20")).toBeInTheDocument();
    expect(
      within(esmTable()).getByRole("button", { name: "V32I" }),
    ).toBeInTheDocument();
    expect(within(esmTable()).queryByRole("button", { name: "M19K" })).toBeNull();
  });

  it("starts its caption at the left edge, so the caption stays in view when the table scrolls sideways", () => {
    renderCard({ branches: [esm] });

    const text = screen.getByText("Showing the top 12 of 20");

    expect(text.closest("caption")).toHaveClass("text-left");
    expect(text).toHaveClass("sticky", "left-2");
  });

  it("has no cap caption when the branch has no more than 12 rows", () => {
    renderCard({ branches: [{ ...esm, rows: esm.rows.slice(0, 12) }] });

    expect(bodyRows(esmTable())).toHaveLength(12);
    expect(screen.queryByText(/Showing the top/)).toBeNull();
  });

  it("names the columns, with the real minus sign in the lowest-delta header and its definition in a title", () => {
    renderCard({ branches: [esm] });

    const headers = within(esmTable()).getAllByRole("columnheader");
    expect(headers.map((header) => header.textContent)).toEqual([
      "Rank",
      "Substitution",
      "Position (sequence index)",
      "Count",
      "Median ΔREU",
      "Min design − min control",
      "SD",
      "n",
    ]);
    const lowest = headers[5];
    expect(lowest.getAttribute("title")).toMatch(
      /lowest design .*minus .*lowest .*control/i,
    );
  });

  it("explains the lowest-delta column and the sequence index in footnotes", () => {
    renderCard({ branches: [esm] });

    expect(
      screen.getByText(/Min design − min control is the lowest design total score minus the lowest/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/not the smallest per-model ΔREU/),
    ).toBeInTheDocument();
    expect(screen.getByText(/not a PDB residue number/)).toBeInTheDocument();
  });

  it("fills a row from the branch's data", () => {
    renderCard({ branches: [esm] });

    const first = within(bodyRows(esmTable())[0]).getAllByRole("cell");
    expect(first.map((cell) => cell.textContent)).toEqual([
      "1",
      "N2K",
      "2",
      "50",
      "11.63",
      "7.36",
      "1.81",
      "20",
    ]);
  });

  it("colors a negative lowest delta with the success token and a visible minus sign", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });
    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    const table = screen.getByRole("table", { name: "Top mutations, ProteinMPNN" });
    const row = bodyRows(table).find((candidate) =>
      within(candidate).queryByRole("button", { name: "M19K" }),
    );
    const cells = within(row ?? table).getAllByRole("cell");
    expect(within(cells[5]).getByText("−1.20")).toHaveClass("text-success");
    expect(within(cells[4]).getByText("0.35")).not.toHaveClass("text-success");
  });

  it("shows the join mismatch's own reason in one cell across the energy columns", () => {
    const reason =
      "Energy row 1 is at position 5, but frequency rank 1 is at position 2.";
    renderCard({
      branches: [withRow(esm, 1, { energy: null, box: null, joinMismatch: reason })],
    });

    const row = bodyRows(esmTable())[0];
    const cells = within(row).getAllByRole("cell");
    expect(cells).toHaveLength(5);
    expect(cells[0]).toHaveTextContent("1");
    expect(cells[1]).toHaveTextContent("N2K");
    expect(cells[3]).toHaveTextContent("50");
    expect(cells[4]).toHaveAttribute("colspan", "4");
    expect(cells[4]).toHaveTextContent(reason);
  });

  it("says there is no energy row for a mutation outside the scored top-N", () => {
    renderCard({
      branches: [withRow(esm, 2, { energy: null, box: null, joinMismatch: null })],
    });

    const cells = within(bodyRows(esmTable())[1]).getAllByRole("cell");
    expect(cells[4]).toHaveAttribute("colspan", "4");
    expect(cells[4]).toHaveTextContent(
      "No energy row for this mutation (outside the scored top-N)",
    );
  });

  it("shows the energy summary's own median for a row that has no box", () => {
    renderCard({ branches: [withRow(esm, 1, { box: null })] });

    const cells = within(bodyRows(esmTable())[0]).getAllByRole("cell");
    expect(cells[4]).toHaveTextContent("11.63");
  });
});

describe("ResultsBranchCard — selecting a mutation", () => {
  it("selects a row with its substitution button, marks it, and a second press clears it", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const button = within(esmTable()).getByRole("button", { name: "I4K" });
    expect(button).toHaveAttribute("aria-pressed", "false");

    await user.click(button);

    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 3 });
    const row = bodyRows(esmTable())[2];
    expect(row).toHaveAttribute("data-state", "selected");
    expect(row).toHaveAttribute("data-selection-indicator", "true");
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(
      bodyRows(esmTable()).filter((candidate) =>
        candidate.hasAttribute("data-state"),
      ),
    ).toHaveLength(1);

    await user.click(button);

    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(row).not.toHaveAttribute("data-state");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("selects from the keyboard with Enter and with Space", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const first = within(esmTable()).getByRole("button", { name: "N2K" });
    const second = within(esmTable()).getByRole("button", { name: "G3K" });

    first.focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 1 });

    second.focus();
    await user.keyboard(" ");
    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 2 });
    expect(bodyRows(esmTable())[1]).toHaveAttribute("data-state", "selected");
    expect(bodyRows(esmTable())[0]).not.toHaveAttribute("data-state");
  });

  it("shows another branch's selection on none of this branch's rows", () => {
    renderCard({ branches: [esm, pmpnn], initial: { branch: "pmpnn", rank: 1 } });

    expect(
      bodyRows(esmTable()).some((row) => row.hasAttribute("data-state")),
    ).toBe(false);
  });

  it("selects through a bar, marks both, and the table and the chart agree", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });

    await user.click(within(chart).getByRole("graphics-symbol", { name: /^Rank 3,/ }));

    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 3 });
    expect(bodyRows(esmTable())[2]).toHaveAttribute("data-state", "selected");
    expect(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 3,/ }),
    ).toHaveAttribute("stroke", "var(--foreground)");
  });

  it("selects through a bar from the keyboard", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });

    within(chart).getByRole("graphics-symbol", { name: /^Rank 4,/ }).focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 4 });

    within(chart).getByRole("graphics-symbol", { name: /^Rank 5,/ }).focus();
    await user.keyboard(" ");
    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 5 });
    expect(bodyRows(esmTable())[4]).toHaveAttribute("data-state", "selected");
  });

  it("selects a mutation below the table's cut-off through its bar, with no row to mark", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });

    await user.click(within(chart).getByRole("graphics-symbol", { name: /^Rank 13,/ }));

    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 13 });
    expect(
      bodyRows(esmTable()).some((row) => row.hasAttribute("data-state")),
    ).toBe(false);
    expect(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 13,/ }),
    ).toHaveAttribute("stroke", "var(--foreground)");
  });

  it("draws the frequency chart of every row up to 30, not only the table's 12, and swaps it with the tab", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });

    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });
    expect(within(chart).getAllByRole("graphics-symbol")).toHaveLength(20);

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    const next = await screen.findByRole("group", {
      name: "Mutation frequency, ProteinMPNN",
    });
    expect(within(next).getAllByRole("graphics-symbol")[0]).toHaveAccessibleName(
      "Rank 1, N2S, 50 models",
    );
    expect(
      screen.queryByRole("group", { name: "Mutation frequency, ESM" }),
    ).toBeNull();
  });

  it("draws only the top 30 bars of a longer frequency file, and says so", async () => {
    const long: BranchResult = {
      ...esm,
      rows: Array.from({ length: 45 }, (_, index) => ({
        ...esm.rows[index % esm.rows.length],
        rank: index + 1,
        position: index + 2,
        label: `N${String(index + 2)}K`,
      })),
    };
    renderCard({ branches: [long] });

    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });
    expect(within(chart).getAllByRole("graphics-symbol")).toHaveLength(30);
    expect(
      screen.getByText("The chart shows the top 30 of 45 substitutions."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Showing the top 12 of 45"),
    ).toBeInTheDocument();
  });

  it("has no chart note when every row fits", async () => {
    renderCard({ branches: [esm] });

    await screen.findByRole("group", { name: "Mutation frequency, ESM" });
    expect(screen.queryByText(/The chart shows the top/)).toBeNull();
  });

  it("drops the chart's tooltip with the tab", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });
    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });
    focusWithKeyboard(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 2,/ }),
    );
    expect(await findChartTooltip()).toHaveTextContent("G3K");

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    await screen.findByRole("group", { name: "Mutation frequency, ProteinMPNN" });
    expect(chartTooltip()).toBeNull();
  });

  it("draws the box plot of the active branch under the frequency chart, and swaps it with the tab", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });

    const frequency = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });
    const plot = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ESM",
    });
    expect(within(plot).getAllByRole("graphics-symbol")).toHaveLength(20);
    expect(
      frequency.compareDocumentPosition(plot) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "ΔREU distribution by mutation" }),
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    const next = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ProteinMPNN",
    });
    expect(within(next).getAllByRole("graphics-symbol")[0]).toHaveAccessibleName(
      /^Rank 1, N2S, n = 20, median 6\.17,/,
    );
    expect(
      screen.queryByRole("group", { name: "ΔREU distribution by mutation, ESM" }),
    ).toBeNull();
  });

  it("selects through a box, and the table, the bar and the box all show the pick", async () => {
    const onSelect = vi.fn();
    const { user } = renderCard({ branches: [esm], onSelect });
    const plot = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ESM",
    });
    const chart = await screen.findByRole("group", {
      name: "Mutation frequency, ESM",
    });

    await user.click(within(plot).getByRole("graphics-symbol", { name: /^Rank 3,/ }));

    expect(onSelect).toHaveBeenLastCalledWith({ branch: "esm", rank: 3 });
    expect(bodyRows(esmTable())[2]).toHaveAttribute("data-state", "selected");
    expect(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 3,/ }),
    ).toHaveAttribute("stroke", "var(--foreground)");
    expect(
      within(plot).getByRole("graphics-symbol", { name: /^Rank 3,/ }),
    ).toHaveAccessibleName(/, selected$/);

    await user.click(within(plot).getByRole("graphics-symbol", { name: /^Rank 3,/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("follows a pick made in the table or a bar into the box plot", async () => {
    const { user } = renderCard({ branches: [esm] });
    const plot = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ESM",
    });

    await user.click(within(esmTable()).getByRole("button", { name: "G3K" }));

    expect(
      within(plot).getByRole("graphics-symbol", { name: /^Rank 2,/ }),
    ).toHaveAccessibleName(/, selected$/);
  });

  it("keeps the box plot's tooltip from outliving the tab", async () => {
    const { user } = renderCard({ branches: [esm, pmpnn] });
    const plot = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ESM",
    });
    focusWithKeyboard(
      within(plot).getByRole("graphics-symbol", { name: /^Rank 2,/ }),
    );
    expect(await findChartTooltip()).toHaveTextContent("G3K");

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ProteinMPNN",
    });
    expect(chartTooltip()).toBeNull();
  });
});
