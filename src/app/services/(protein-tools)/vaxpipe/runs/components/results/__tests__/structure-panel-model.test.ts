import { readFixture } from "@/lib/vaxpipe/results/__tests__/fixtures";
import type { BranchMutationRow } from "@/lib/vaxpipe/results/types";

import {
  focusOf,
  markedRowCount,
  markerRequestOf,
  parseMarkerRequest,
  residueMapping,
  targetOf,
  type ResidueMapping,
} from "../structure-panel-model";
import { readyBranch } from "./results-test-data";

// Chain A of 3ft7 starts at residue 8 and has no gaps or insertion codes, so a
// sequence position is residue `position + 7`.
const pdb = readFixture("3ft7.pdb");
const rows = readyBranch("esm").rows;

function rowOfRank(rank: number): BranchMutationRow {
  const row = rows.find((candidate) => candidate.rank === rank);
  if (row === undefined) throw new Error(`no ESM row of rank ${String(rank)}`);
  return row;
}

function matchedMapping(
  mapRows: readonly BranchMutationRow[] = rows,
): Extract<ResidueMapping, { status: "matched" }> {
  const mapping = residueMapping(pdb, null, "A", mapRows);
  if (mapping.status !== "matched") {
    throw new Error(`expected a match, got ${mapping.status}`);
  }
  return mapping;
}

describe("markedRowCount", () => {
  it("marks the top 8 rows", () => {
    expect(markedRowCount).toBe(8);
  });
});

describe("residueMapping", () => {
  it("is loading while the file has neither arrived nor failed", () => {
    expect(residueMapping(undefined, null, "A", rows)).toEqual({
      status: "loading",
    });
  });

  it("carries the read failure's own message, condensed, not a generic one", () => {
    expect(
      residueMapping(
        undefined,
        new Error("The BV-BRC workspace service did not respond"),
        "A",
        rows,
      ),
    ).toEqual({
      status: "read-error",
      message: "The BV-BRC workspace service did not respond",
    });
  });

  it("has nothing to mark when the branch has no rows", () => {
    expect(residueMapping(pdb, null, "A", [])).toEqual({ status: "no-rows" });
  });

  it("maps the top 8 rows to the structure file's residue numbers", () => {
    const mapping = matchedMapping();

    expect(mapping.count).toBe(8);
    expect(
      mapping.markers.map((marker) => [
        marker.label,
        marker.sequencePosition,
        marker.resSeq,
        marker.insCode,
        marker.chain,
      ]),
    ).toEqual([
      ["N2K", 2, 9, "", "A"],
      ["G3K", 3, 10, "", "A"],
      ["I4K", 4, 11, "", "A"],
      ["K5R", 5, 12, "", "A"],
      ["Y9R", 9, 16, "", "A"],
      ["Q12K", 12, 19, "", "A"],
      ["W14L", 14, 21, "", "A"],
      ["R17K", 17, 24, "", "A"],
    ]);
  });

  it("checks every row, not only the top 8 it draws: a row below them that does not match refuses them all", () => {
    const withBadTail = rows.map((row) =>
      row.rank === 10 ? { ...row, wildType: "W" } : row,
    );

    expect(residueMapping(pdb, null, "A", withBadTail)).toEqual({
      status: "unmatched",
      reason: "N26G: residue 26 of chain A is ASN, expected TRP",
    });
  });

  it("says how many rows were checked and how many could not be", () => {
    const mapping = matchedMapping();
    expect(mapping.checked).toBe(rows.length);
    expect(mapping.unverified).toBe(0);

    const noWildType = rows.map((row) =>
      row.rank === 12 ? { ...row, wildType: "" } : row,
    );
    const partial = matchedMapping(noWildType);
    expect(partial.unverified).toBe(1);
    expect(partial.count).toBe(8);
    expect(partial.markers).toEqual(mapping.markers);
  });

  it("counts substitutions, not markers, when two share a position", () => {
    const shared = rows.map((row) =>
      row.rank === 2
        ? { ...row, label: "N2S", position: 2, wildType: "N", mutant: "S" }
        : row,
    );

    const mapping = matchedMapping(shared);

    expect(mapping.count).toBe(8);
    expect(mapping.markers).toHaveLength(7);
    expect(mapping.markers[0].label).toBe("N2K/N2S");
  });

  it("refuses all of them, naming the first that does not match", () => {
    const wrong = rows.map((row) =>
      row.rank === 3 ? { ...row, wildType: "W" } : row,
    );

    expect(residueMapping(pdb, null, "A", wrong)).toEqual({
      status: "unmatched",
      reason: "I4K: residue 4 of chain A is ILE, expected TRP",
    });
  });

  it("says so when the chain has no residues in the file", () => {
    expect(residueMapping(pdb, null, "Z", rows)).toEqual({
      status: "unmatched",
      reason: "No residues of chain Z could be read from the structure.",
    });
  });
});

describe("focusOf", () => {
  const mapping = matchedMapping();

  it("is none without a pick", () => {
    expect(focusOf(pdb, "A", rows, mapping, undefined)).toEqual({
      status: "none",
    });
  });

  it("is none until the rows are mapped", () => {
    for (const unmapped of [
      { status: "loading" },
      { status: "no-rows" },
      { status: "unmatched", reason: "no" },
    ] as const) {
      expect(focusOf(pdb, "A", rows, unmapped, rowOfRank(1))).toEqual({
        status: "none",
      });
    }
    expect(focusOf(undefined, "A", rows, mapping, rowOfRank(1))).toEqual({
      status: "none",
    });
  });

  it("takes a top row's marker from the mapping, without reading the structure again", () => {
    // A text that would fail to map shows the structure is not consulted.
    expect(focusOf("not a pdb", "A", rows, mapping, rowOfRank(3))).toEqual({
      status: "top",
      marker: mapping.markers[2],
    });
  });

  it("maps a pick below the top rows on its own", () => {
    const focus = focusOf(pdb, "A", rows, mapping, rowOfRank(10));

    expect(focus).toEqual({
      status: "outside",
      marker: {
        label: "N26G",
        sequencePosition: 26,
        resSeq: 33,
        insCode: "",
        chain: "A",
      },
    });
  });

  it("keeps a pick below the top rows as its own substitution when it shares a residue with a top row", () => {
    const shared = rows.map((row) =>
      row.rank === 10
        ? { ...row, label: "N2S", position: 2, wildType: "N", mutant: "S" }
        : row,
    );
    const sharedMapping = matchedMapping(shared);

    expect(
      focusOf(pdb, "A", shared, sharedMapping, shared[9]),
    ).toEqual({
      status: "outside",
      marker: {
        label: "N2S",
        sequencePosition: 2,
        resSeq: 9,
        insCode: "",
        chain: "A",
      },
    });
    // The top row at that residue is still a top row.
    expect(focusOf(pdb, "A", shared, sharedMapping, shared[0])).toEqual({
      status: "top",
      marker: sharedMapping.markers[0],
    });
  });

  it("gives the reason when a pick below the top rows does not match its own residue", () => {
    const wrong = rows.map((row) =>
      row.rank === 10 ? { ...row, wildType: "W" } : row,
    );

    expect(focusOf(pdb, "A", wrong, mapping, wrong[9])).toEqual({
      status: "unmatched",
      reason: "N26G: residue 26 of chain A is ASN, expected TRP",
    });
  });
});

describe("markerRequestOf", () => {
  const mapping = matchedMapping();
  const top = rows.slice(0, 8);

  it("is null unless the rows are mapped", () => {
    for (const unmapped of [
      { status: "loading" },
      { status: "read-error", message: "down" },
      { status: "no-rows" },
      { status: "unmatched", reason: "no" },
    ] as const) {
      expect(markerRequestOf(unmapped, { status: "none" })).toBeNull();
    }
  });

  it("asks for every marked residue and no focus when nothing is picked", () => {
    const request = markerRequestOf(mapping, { status: "none" });

    expect(request).not.toBeNull();
    expect(parseMarkerRequest(request ?? "")).toEqual({
      markers: top.map((row) => ({
        chain: "A",
        resSeq: row.position + 7,
        insCode: "",
      })),
      focus: null,
    });
  });

  it("adds the focus for a top pick and for one outside the top rows", () => {
    const topPick = markerRequestOf(mapping, {
      status: "top",
      marker: mapping.markers[2],
    });
    const outsideMarker = {
      label: "N26G",
      sequencePosition: 26,
      resSeq: 33,
      insCode: "",
      chain: "A",
    };
    const outsidePick = markerRequestOf(mapping, {
      status: "outside",
      marker: outsideMarker,
    });

    expect(parseMarkerRequest(topPick ?? "").focus).toEqual({
      chain: "A",
      resSeq: 11,
      insCode: "",
    });
    expect(parseMarkerRequest(outsidePick ?? "").focus).toEqual({
      chain: "A",
      resSeq: 33,
      insCode: "",
    });
  });

  it("asks for no focus when the pick could not be mapped", () => {
    const request = markerRequestOf(mapping, {
      status: "unmatched",
      reason: "no",
    });

    expect(parseMarkerRequest(request ?? "").focus).toBeNull();
  });

  it("is the same string for the same marks, whatever objects made them, so an effect keyed on it runs once", () => {
    const again = matchedMapping([...rows]);

    expect(markerRequestOf(again, { status: "none" })).toBe(
      markerRequestOf(mapping, { status: "none" }),
    );
    expect(markerRequestOf(mapping, { status: "none" })).not.toBe(
      markerRequestOf(mapping, { status: "top", marker: mapping.markers[0] }),
    );
  });
});

describe("targetOf", () => {
  it("keeps the chain, residue number and insertion code, and drops the rest", () => {
    expect(
      targetOf({
        label: "G7T",
        sequencePosition: 7,
        resSeq: 14,
        insCode: "A",
        chain: "B",
      }),
    ).toEqual({ chain: "B", resSeq: 14, insCode: "A" });
  });
});
