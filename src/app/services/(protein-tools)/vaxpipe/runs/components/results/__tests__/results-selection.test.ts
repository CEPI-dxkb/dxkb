import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import { selectedMutationOf } from "../results-selection";

function row(rank: number, label: string): BranchMutationRow {
  return {
    rank,
    position: rank + 1,
    wildType: "N",
    mutation: "K",
    label,
    count: 50,
    energy: null,
    box: null,
    boxSource: null,
    deltas: [],
    joinMismatch: null,
  };
}

const branches = [
  { branch: "esm" as const, rows: [row(1, "N2K"), row(2, "G3K")] },
  { branch: "pmpnn" as const, rows: [row(1, "I4K")] },
];

describe("selectedMutationOf", () => {
  it("finds the row of the selected branch by its rank", () => {
    expect(selectedMutationOf(branches, { branch: "esm", rank: 2 })).toEqual({
      branch: "esm",
      row: row(2, "G3K"),
    });
    expect(
      selectedMutationOf(branches, { branch: "pmpnn", rank: 1 })?.row.label,
    ).toBe("I4K");
  });

  it("is null without a selection", () => {
    expect(selectedMutationOf(branches, null)).toBeNull();
  });

  it("is null for a branch or a rank that is not there", () => {
    expect(selectedMutationOf(branches, { branch: "indes", rank: 1 })).toBeNull();
    expect(selectedMutationOf(branches, { branch: "pmpnn", rank: 2 })).toBeNull();
  });
});
