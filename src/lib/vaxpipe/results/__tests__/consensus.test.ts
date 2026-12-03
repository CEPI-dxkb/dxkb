import { buildConsensus } from "../consensus";
import { joinBranch } from "../join";
import {
  parseEnergySamplesCsv,
  parseEnergySummaryCsv,
  parseFrequencyCsv,
} from "../parse";
import type { BoxStats, BranchMutationRow, VaxpipeBranch } from "../types";

import { fixtureBranches, fixtureName, readBranchFixture } from "./fixtures";

function box(med: number): BoxStats {
  return { lo: med - 1, q1: med - 0.5, med, q3: med + 0.5, hi: med + 1, n: 20 };
}

/** `value` itself, or a failed test when a box the fixtures should give is missing. */
function presentBox(value: BoxStats | null): BoxStats {
  if (value === null) throw new Error("expected a box, found none");
  return value;
}

function row(
  rank: number,
  position: number,
  wildType: string,
  mutation: string,
  count: number,
  med: number | null,
): BranchMutationRow {
  return {
    rank,
    position,
    wildType,
    mutation,
    label: `${wildType}${String(position)}${mutation}`,
    count,
    energy: null,
    box: med === null ? null : box(med),
    boxSource: med === null ? null : "summary",
    deltas: [],
    joinMismatch: null,
  };
}

function fixtureBranchRows(branch: VaxpipeBranch): BranchMutationRow[] {
  return joinBranch(
    parseFrequencyCsv(
      readBranchFixture(branch, "frequency"),
      fixtureName(branch, "frequency"),
    ),
    parseEnergySummaryCsv(
      readBranchFixture(branch, "summary"),
      fixtureName(branch, "summary"),
    ),
    parseEnergySamplesCsv(
      readBranchFixture(branch, "samples"),
      fixtureName(branch, "samples"),
    ),
  ).rows;
}

describe("buildConsensus on the real 3ft7 fixtures", () => {
  const consensus = buildConsensus(
    fixtureBranches.map((branch) => ({
      branch,
      rows: fixtureBranchRows(branch),
    })),
  );

  it("sorts by the number of branches that proposed the substitution", () => {
    expect(consensus.length).toBeGreaterThan(0);
    for (let index = 1; index < consensus.length; index += 1) {
      expect(consensus[index - 1].branches.length).toBeGreaterThanOrEqual(
        consensus[index].branches.length,
      );
    }
  });

  it("finds substitutions that more than one branch agreed on", () => {
    const shared = consensus.filter((entry) => entry.branches.length > 1);
    expect(shared.length).toBeGreaterThan(0);
  });

  it("never lists a branch twice for one substitution", () => {
    for (const entry of consensus) {
      const names = new Set(entry.branches.map((item) => item.branch));
      expect(names.size).toBe(entry.branches.length);
    }
  });

  it("totals the per-branch counts and keys by position:wildType:mutation", () => {
    for (const entry of consensus) {
      expect(entry.key).toBe(
        `${String(entry.position)}:${entry.wildType}:${entry.mutation}`,
      );
      expect(entry.totalCount).toBe(
        entry.branches.reduce((sum, item) => sum + item.count, 0),
      );
    }
  });
});

describe("buildConsensus: the real 3ft7 values", () => {
  const consensus = buildConsensus(
    fixtureBranches.map((branch) => ({
      branch,
      rows: fixtureBranchRows(branch),
    })),
  );

  it("lists 55 distinct substitutions across the three branches", () => {
    expect(consensus).toHaveLength(55);
  });

  it("puts these six first, with each branch's rank and count and the summed count", () => {
    // Ties on the branch count break on the summed count, then file order.
    expect(
      consensus.slice(0, 6).map((entry) => ({
        key: entry.key,
        label: entry.label,
        branches: entry.branches.map(({ branch, rank, count }) => ({
          branch,
          rank,
          count,
        })),
        totalCount: entry.totalCount,
      })),
    ).toEqual([
      {
        key: "19:M:K",
        label: "M19K",
        branches: [
          { branch: "esm", rank: 13, count: 45 },
          { branch: "pmpnn", rank: 9, count: 50 },
        ],
        totalCount: 95,
      },
      {
        key: "43:N:K",
        label: "N43K",
        branches: [
          { branch: "esm", rank: 17, count: 34 },
          { branch: "pmpnn", rank: 12, count: 50 },
        ],
        totalCount: 84,
      },
      {
        key: "10:I:V",
        label: "I10V",
        branches: [
          { branch: "pmpnn", rank: 3, count: 50 },
          { branch: "indes", rank: 6, count: 16 },
        ],
        totalCount: 66,
      },
      {
        key: "32:V:I",
        label: "V32I",
        branches: [
          { branch: "esm", rank: 12, count: 50 },
          { branch: "indes", rank: 7, count: 15 },
        ],
        totalCount: 65,
      },
      {
        key: "33:C:V",
        label: "C33V",
        branches: [
          { branch: "esm", rank: 14, count: 42 },
          { branch: "pmpnn", rank: 20, count: 18 },
        ],
        totalCount: 60,
      },
      {
        key: "2:N:K",
        label: "N2K",
        branches: [{ branch: "esm", rank: 1, count: 50 }],
        totalCount: 50,
      },
    ]);
  });

  it("keeps the recomputed quartiles of the top substitution, and takes the lowest median as its best", () => {
    // These fixtures predate delta_q1/delta_q3, so every quartile below is
    // recomputed from the samples (linear interpolation, 3 dp samples).
    const [top] = consensus;
    const [esmBranch, pmpnnBranch] = top.branches;
    const esm = presentBox(esmBranch.box);
    const pmpnn = presentBox(pmpnnBranch.box);
    expect(esm.lo).toBe(-0.858);
    expect(esm.q1).toBeCloseTo(0.84825, 5);
    expect(esm.med).toBeCloseTo(2.117, 5);
    expect(esm.q3).toBeCloseTo(4.2355, 5);
    expect(esm.hi).toBe(5.724);
    expect(esm.n).toBe(20);
    expect(pmpnn).toMatchObject({ lo: -1.2, hi: 7.164, n: 20 });
    expect(pmpnn.q1).toBeCloseTo(-0.384, 5);
    expect(pmpnn.med).toBeCloseTo(0.3525, 5);
    expect(pmpnn.q3).toBeCloseTo(1.682, 5);
    expect(top.bestMedianDelta).toBeCloseTo(0.3525, 5);
  });

  it("gives a substitution only one branch proposed that branch's own box", () => {
    const n2k = consensus.find((entry) => entry.label === "N2K");
    expect(n2k?.branches).toHaveLength(1);
    const only = presentBox(n2k?.branches[0].box ?? null);
    expect(only.lo).toBe(7.363);
    expect(only.q1).toBeCloseTo(9.23625, 5);
    expect(only.q3).toBeCloseTo(12.09175, 5);
    expect(only.hi).toBe(12.99);
    expect(n2k?.bestMedianDelta).toBeCloseTo(11.6305, 5);
  });
});

describe("buildConsensus ordering and aggregation", () => {
  const esm = [
    row(1, 7, "G", "T", 10, -2),
    row(2, 2, "N", "K", 50, 5),
    row(3, 9, "Y", "R", 20, null),
  ];
  const pmpnn = [row(1, 2, "N", "K", 5, 3), row(2, 7, "G", "T", 8, -4)];
  const indes = [row(1, 11, "A", "V", 99, 1)];

  const result = buildConsensus([
    { branch: "esm", rows: esm },
    { branch: "pmpnn", rows: pmpnn },
    { branch: "indes", rows: indes },
  ]);

  it("sorts by branch count, then total count, then insertion order", () => {
    // G7T: 2 branches, total 18. N2K: 2 branches, total 55. Then the singles
    // by total count: A11V 99, Y9R 20.
    expect(result.map((entry) => entry.label)).toEqual([
      "N2K",
      "G7T",
      "A11V",
      "Y9R",
    ]);
  });

  it("keeps insertion order when branch count and total are equal", () => {
    const tie = buildConsensus([
      {
        branch: "esm",
        rows: [row(1, 5, "A", "K", 10, 0), row(2, 6, "B", "K", 10, 0)],
      },
    ]);
    expect(tie.map((entry) => entry.label)).toEqual(["A5K", "B6K"]);
  });

  it("records each branch's rank, count and box", () => {
    const g7t = result.find((entry) => entry.label === "G7T");
    expect(g7t?.branches).toEqual([
      { branch: "esm", rank: 1, count: 10, box: box(-2) },
      { branch: "pmpnn", rank: 2, count: 8, box: box(-4) },
    ]);
    expect(g7t?.totalCount).toBe(18);
  });

  it("takes the best (lowest) median from the box, whichever source it came from", () => {
    expect(result.find((entry) => entry.label === "G7T")?.bestMedianDelta).toBe(
      -4,
    );
    expect(result.find((entry) => entry.label === "N2K")?.bestMedianDelta).toBe(
      3,
    );
  });

  it("uses a branch's energy row median when its row has no box, as the table does", () => {
    const withEnergyOnly: BranchMutationRow = {
      ...row(1, 12, "C", "W", 30, null),
      energy: { deltaMedian: -6 } as NonNullable<BranchMutationRow["energy"]>,
    };
    const [entry] = buildConsensus([
      { branch: "esm", rows: [withEnergyOnly] },
      { branch: "pmpnn", rows: [row(1, 12, "C", "W", 20, 4)] },
    ]);

    // -6 from the esm row's own median, 4 from the pmpnn box: the lowest wins.
    expect(entry.bestMedianDelta).toBe(-6);
  });

  it("has no best median when no branch has a box", () => {
    expect(
      result.find((entry) => entry.label === "Y9R")?.bestMedianDelta,
    ).toBeNull();
  });

  it("counts a branch once even if its file repeats a substitution", () => {
    const repeated = buildConsensus([
      {
        branch: "esm",
        rows: [row(1, 2, "N", "K", 50, 1), row(2, 2, "N", "K", 7, -9)],
      },
    ]);
    expect(repeated).toHaveLength(1);
    expect(repeated[0].branches).toHaveLength(1);
    expect(repeated[0].totalCount).toBe(50);
    expect(repeated[0].bestMedianDelta).toBe(1);
  });

  it("returns nothing for no branches", () => {
    expect(buildConsensus([])).toEqual([]);
  });
});
