import { render, screen, within } from "@testing-library/react";

import type { ConsensusRow, VaxpipeBranch } from "@/lib/vaxpipe/results/types";

import { ResultsConsensusTable } from "../results-consensus-table";

function consensusRow(
  position: number,
  overrides: Partial<ConsensusRow> = {},
  branches: { branch: VaxpipeBranch; rank: number; count: number }[] = [
    { branch: "esm", rank: 1, count: 50 },
  ],
): ConsensusRow {
  return {
    key: `${String(position)}:N:K`,
    position,
    wildType: "N",
    mutation: "K",
    label: `N${String(position)}K`,
    branches: branches.map((item) => ({ ...item, box: null })),
    totalCount: branches.reduce((sum, item) => sum + item.count, 0),
    bestMedianDelta: 1.5,
    ...overrides,
  };
}

function manyRows(count: number): ConsensusRow[] {
  return Array.from({ length: count }, (_, index) => consensusRow(index + 2));
}

function renderTable(
  rows: ConsensusRow[],
  props: { branchCount?: number; sample?: string | null } = {},
) {
  return render(
    <ResultsConsensusTable
      rows={rows}
      branchCount={props.branchCount ?? 2}
      sample={props.sample === undefined ? "3ft7" : props.sample}
    />,
  );
}

function bodyRows() {
  const table = screen.getByRole("table", { name: "Consensus substitutions" });
  return within(table)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("columnheader").length === 0);
}

describe("ResultsConsensusTable — banner", () => {
  it("counts the distinct substitutions, the branches and names the sample", () => {
    renderTable(manyRows(37), { branchCount: 2 });

    expect(
      screen.getByText(
        "37 distinct substitutions proposed across 2 design branches for sample 3ft7",
      ),
    ).toBeInTheDocument();
  });

  it("uses the singular for one substitution and one branch", () => {
    renderTable(manyRows(1), { branchCount: 1 });

    expect(
      screen.getByText(
        "1 distinct substitution proposed across 1 design branch for sample 3ft7",
      ),
    ).toBeInTheDocument();
  });

  it("leaves the sample out when there is none", () => {
    renderTable(manyRows(3), { sample: null });

    expect(
      screen.getByText(
        "3 distinct substitutions proposed across 2 design branches",
      ),
    ).toBeInTheDocument();
  });

  it("says so, with no table, when no branch proposed anything", () => {
    renderTable([], { branchCount: 1 });

    expect(
      screen.getByText(
        "0 distinct substitutions proposed across 1 design branch for sample 3ft7",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("ResultsConsensusTable — table", () => {
  it("has the five columns", () => {
    renderTable(manyRows(2));

    expect(
      screen.getAllByRole("columnheader").map((cell) => cell.textContent),
    ).toEqual([
      "Substitution",
      "Position (sequence index)",
      "Branches",
      "Total count",
      "Best median ΔREU",
    ]);
  });

  it("lists the rows in the order given, each with its label, residues, position and branches", () => {
    renderTable([
      consensusRow(
        19,
        { label: "M19K", wildType: "M", mutation: "K", totalCount: 95 },
        [
          { branch: "esm", rank: 13, count: 47 },
          { branch: "pmpnn", rank: 9, count: 48 },
        ],
      ),
      consensusRow(2, { label: "N2K" }, [{ branch: "esm", rank: 1, count: 50 }]),
    ]);

    const [first, second] = bodyRows();
    const firstCells = within(first).getAllByRole("cell");
    expect(firstCells[0]).toHaveTextContent("M19K");
    expect(firstCells[0]).toHaveTextContent("M → K");
    expect(firstCells[1]).toHaveTextContent("19");
    expect(
      within(firstCells[2])
        .getAllByText(/#/)
        .map((badge) => badge.textContent),
    ).toEqual(["ESM #13", "ProteinMPNN #9"]);
    expect(firstCells[3]).toHaveTextContent("95");
    expect(within(second).getAllByRole("cell")[0]).toHaveTextContent("N2K");
    expect(
      within(within(second).getAllByRole("cell")[2]).getByText("ESM #1"),
    ).toBeInTheDocument();
  });

  it("shows each branch badge as its method label and rank, with the rank and count as visually-hidden text", () => {
    renderTable([
      consensusRow(
        19,
        { label: "M19K", wildType: "M", mutation: "K", totalCount: 95 },
        [
          { branch: "esm", rank: 13, count: 47 },
          { branch: "pmpnn", rank: 9, count: 48 },
          { branch: "indes", rank: 3, count: 1234 },
        ],
      ),
    ]);

    const branchesCell = within(bodyRows()[0]).getAllByRole("cell")[2];
    // What is seen names the method as the rest of the page does...
    expect(
      within(branchesCell)
        .getAllByText(/#/)
        .map((badge) => badge.textContent),
    ).toEqual(["ESM #13", "ProteinMPNN #9", "Interface design #3"]);
    // ...and what is read out adds the rank and count, without the label twice.
    const hidden = [...branchesCell.querySelectorAll(".sr-only")];
    expect(hidden.map((item) => item.textContent)).toEqual([
      " (rank 13, count 47)",
      " (rank 9, count 48)",
      " (rank 3, count 1,234)",
    ]);
    expect(branchesCell).toHaveTextContent(
      "ESM #13 (rank 13, count 47)ProteinMPNN #9 (rank 9, count 48)Interface design #3 (rank 3, count 1,234)",
    );
  });

  it("formats a large total with thousands separators", () => {
    renderTable([consensusRow(2, { totalCount: 12345 })]);

    expect(within(bodyRows()[0]).getAllByRole("cell")[3]).toHaveTextContent(
      "12,345",
    );
  });

  it("shows only the first 20 rows, and says how many there are", () => {
    renderTable(manyRows(37));

    const rows = bodyRows();
    expect(rows).toHaveLength(20);
    expect(within(rows[0]).getAllByRole("cell")[0]).toHaveTextContent("N2K");
    expect(within(rows[19]).getAllByRole("cell")[0]).toHaveTextContent("N21K");
    expect(screen.getByText("Showing the top 20 of 37")).toBeInTheDocument();
  });

  it("starts its caption at the left edge, so the caption stays in view when the table scrolls sideways", () => {
    renderTable(manyRows(37));

    const text = screen.getByText("Showing the top 20 of 37");

    expect(text.closest("caption")).toHaveClass("text-left");
    expect(text).toHaveClass("sticky", "left-2");
  });

  it("shows every row and no cut-off caption for 20 or fewer", () => {
    renderTable(manyRows(20));

    expect(bodyRows()).toHaveLength(20);
    expect(screen.queryByText(/Showing the top/)).toBeNull();
  });
});

describe("ResultsConsensusTable — best median ΔREU", () => {
  function deltaCell(value: number | null) {
    renderTable([consensusRow(2, { bestMedianDelta: value })]);
    return within(bodyRows()[0]).getAllByRole("cell")[4];
  }

  it("shows a negative value with the minus sign and the success color", () => {
    const cell = deltaCell(-1.797);

    expect(cell).toHaveTextContent("−1.80");
    expect(within(cell).getByText("−1.80")).toHaveClass("text-success");
  });

  it("shows a positive value without a sign or the success color", () => {
    const cell = deltaCell(0.3525);

    expect(cell).toHaveTextContent("0.35");
    expect(within(cell).getByText("0.35")).not.toHaveClass("text-success");
  });

  it("does not color a negative that rounds to zero, which shows no minus sign", () => {
    const cell = deltaCell(-0.001);

    expect(within(cell).getByText("0.00")).not.toHaveClass("text-success");
  });

  it("shows a dash when no branch has an energy row", () => {
    const cell = deltaCell(null);

    expect(within(cell).getByText("—")).not.toHaveClass("text-success");
  });
});

describe("ResultsConsensusTable — footnotes", () => {
  it("explains the top-ranked cut-off and what ΔREU means", () => {
    renderTable(manyRows(2));

    expect(
      screen.getByText(
        "Each branch contributes only its top-ranked mutations, so a substitution seen in one branch may simply rank below another branch's cut-off.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "ΔREU = design minus relaxed wild-type total score; negative means more stable. REU is not ΔΔG and is not comparable across structures.",
      ),
    ).toBeInTheDocument();
  });
});
