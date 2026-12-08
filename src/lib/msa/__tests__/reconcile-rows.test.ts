import { reconcileRows } from "../reconcile-rows";

describe("reconcileRows", () => {
  it("matches every drawn row that has a sequence", () => {
    expect(reconcileRows(["a", "b", "c"], ["c", "a", "b"])).toEqual({
      matched: 3,
      leavesWithoutSequence: [],
      sequencesWithoutLeaf: [],
    });
  });

  it("reports drawn rows with no sequence and sequences that are not drawn, in input order", () => {
    expect(reconcileRows(["a", "b", "c"], ["a", "ghost", "b", "phantom"])).toEqual({
      matched: 2,
      leavesWithoutSequence: ["ghost", "phantom"],
      sequencesWithoutLeaf: ["c"],
    });
  });

  it("reports nothing matched when the names share nothing", () => {
    expect(reconcileRows(["a", "b"], ["x", "y"])).toEqual({
      matched: 0,
      leavesWithoutSequence: ["x", "y"],
      sequencesWithoutLeaf: ["a", "b"],
    });
  });

  it("counts a leaf name drawn more than once a single time", () => {
    expect(reconcileRows(["a", "b"], ["a", "a", "ghost", "a", "ghost"])).toEqual({
      matched: 1,
      leavesWithoutSequence: ["ghost"],
      sequencesWithoutLeaf: ["b"],
    });
  });

  it("handles an empty alignment or an empty drawing", () => {
    expect(reconcileRows([], ["x"])).toEqual({
      matched: 0,
      leavesWithoutSequence: ["x"],
      sequencesWithoutLeaf: [],
    });
    expect(reconcileRows(["a"], [])).toEqual({
      matched: 0,
      leavesWithoutSequence: [],
      sequencesWithoutLeaf: ["a"],
    });
  });
});
