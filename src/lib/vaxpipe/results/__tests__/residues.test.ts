import { mapMutationsToResidues, readChainResidues } from "../residues";
import { parseFrequencyCsv } from "../parse";

import {
  fixtureBranches,
  fixtureName,
  readBranchFixture,
  readStructureFixture,
} from "./fixtures";

interface AtomOptions {
  record?: string;
  name?: string;
  altLoc?: string;
  resName: string;
  chain: string;
  resSeq: number;
  insCode?: string;
}

/** One fixed-column PDB coordinate record. */
function atomLine(serial: number, options: AtomOptions): string {
  const {
    record = "ATOM  ",
    name = " CA ",
    altLoc = " ",
    resName,
    chain,
    resSeq,
    insCode = " ",
  } = options;
  return (
    record +
    String(serial).padStart(5) +
    " " +
    name +
    altLoc +
    resName +
    " " +
    chain +
    String(resSeq).padStart(4) +
    insCode +
    "   " +
    "   1.000   2.000   3.000  1.00 20.00           C"
  );
}

function pdb(...lines: string[]): string {
  return `${lines.join("\n")}\nEND\n`;
}

const structure = readStructureFixture();

function frequencyRows(branch: (typeof fixtureBranches)[number]) {
  return parseFrequencyCsv(
    readBranchFixture(branch, "frequency"),
    fixtureName(branch, "frequency"),
  ).map((row) => ({
    position: row.position,
    wildType: row.wildType,
    label: `${row.wildType}${String(row.position)}${row.mutation}`,
  }));
}

describe("readChainResidues on the real 3ft7 structure", () => {
  it("reads the 45 residues of chain A, numbered 8 to 52", () => {
    const residues = readChainResidues(structure, "A");
    expect(residues).toHaveLength(45);
    expect(residues[0]).toEqual({ aa: "L", resSeq: 8, insCode: "" });
    expect(residues[44]).toEqual({ aa: "D", resSeq: 52, insCode: "" });
  });

  it("reads only the requested chain, and ignores ANISOU records", () => {
    expect(readChainResidues(structure, "B")).toHaveLength(45);
    expect(readChainResidues(structure, "Z")).toEqual([]);
  });
});

describe("readChainResidues on synthetic records", () => {
  it("keeps insertion codes apart and in file order", () => {
    const residues = readChainResidues(
      pdb(
        atomLine(1, { resName: "GLY", chain: "A", resSeq: 10 }),
        atomLine(2, { resName: "SER", chain: "A", resSeq: 10, insCode: "A" }),
        atomLine(3, { resName: "THR", chain: "A", resSeq: 10, insCode: "B" }),
        atomLine(4, { resName: "LYS", chain: "A", resSeq: 11 }),
      ),
      "A",
    );
    expect(residues).toEqual([
      { aa: "G", resSeq: 10, insCode: "" },
      { aa: "S", resSeq: 10, insCode: "A" },
      { aa: "T", resSeq: 10, insCode: "B" },
      { aa: "K", resSeq: 11, insCode: "" },
    ]);
  });

  it("counts a residue with alternate locations once", () => {
    const residues = readChainResidues(
      pdb(
        atomLine(1, { resName: "GLY", chain: "A", resSeq: 1, altLoc: "A" }),
        atomLine(2, { resName: "GLY", chain: "A", resSeq: 1, altLoc: "B" }),
        atomLine(3, { resName: "LYS", chain: "A", resSeq: 2 }),
      ),
      "A",
    );
    expect(residues.map((residue) => residue.resSeq)).toEqual([1, 2]);
  });

  it("uses only ATOM records with a CA atom name", () => {
    const residues = readChainResidues(
      pdb(
        atomLine(1, { resName: "GLY", chain: "A", resSeq: 1, name: " N  " }),
        atomLine(2, { resName: "GLY", chain: "A", resSeq: 1 }),
        atomLine(5, { resName: "LYS", chain: "A", resSeq: 4, name: " N  " }),
        atomLine(3, {
          record: "HETATM",
          resName: "HOH",
          chain: "A",
          resSeq: 2,
        }),
        atomLine(4, {
          record: "ANISOU",
          resName: "LYS",
          chain: "A",
          resSeq: 3,
        }),
      ),
      "A",
    );
    expect(residues).toEqual([{ aa: "G", resSeq: 1, insCode: "" }]);
  });

  it("marks a non-standard residue with a null amino acid", () => {
    const residues = readChainResidues(
      pdb(atomLine(1, { resName: "MSE", chain: "A", resSeq: 1 })),
      "A",
    );
    expect(residues).toEqual([{ aa: null, resSeq: 1, insCode: "" }]);
  });

  it("stops at the end of the first model", () => {
    const residues = readChainResidues(
      pdb(
        "MODEL        1",
        atomLine(1, { resName: "GLY", chain: "A", resSeq: 1 }),
        "ENDMDL",
        "MODEL        2",
        atomLine(2, { resName: "LYS", chain: "A", resSeq: 2 }),
        "ENDMDL",
      ),
      "A",
    );
    expect(residues).toHaveLength(1);
  });

  it("reads a negative residue number", () => {
    const residues = readChainResidues(
      pdb(atomLine(1, { resName: "ALA", chain: "A", resSeq: -3 })),
      "A",
    );
    expect(residues[0].resSeq).toBe(-3);
  });

  it("tolerates CRLF line endings", () => {
    const text = pdb(
      atomLine(1, { resName: "GLY", chain: "A", resSeq: 1 }),
      atomLine(2, { resName: "LYS", chain: "A", resSeq: 2 }),
    ).replace(/\n/g, "\r\n");
    expect(readChainResidues(text, "A")).toHaveLength(2);
  });
});

describe("mapMutationsToResidues on the real 3ft7 structure", () => {
  it.each(fixtureBranches)(
    "maps all 20 %s positions by sequence index, verifying every wild type",
    (branch) => {
      const result = mapMutationsToResidues(
        structure,
        "A",
        frequencyRows(branch),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      for (const marker of result.markers) {
        // Chain A is contiguous 8..52, so sequence index n is residue n + 7.
        expect(marker.resSeq).toBe(marker.sequencePosition + 7);
        expect(marker.chain).toBe("A");
        expect(marker.insCode).toBe("");
      }
    },
  );

  it("would match 0 of 60 wild types if positions were residue numbers", () => {
    const residues = readChainResidues(structure, "A");
    let byIndex = 0;
    let byResidueNumber = 0;
    let total = 0;
    for (const branch of fixtureBranches) {
      for (const row of frequencyRows(branch)) {
        total += 1;
        if (residues[row.position - 1]?.aa === row.wildType) byIndex += 1;
        if (
          residues.find((residue) => residue.resSeq === row.position)?.aa ===
          row.wildType
        ) {
          byResidueNumber += 1;
        }
      }
    }
    expect(total).toBe(60);
    expect(byIndex).toBe(60);
    expect(byResidueNumber).toBe(0);
  });

  it("collapses two substitutions at one position into one marker", () => {
    const result = mapMutationsToResidues(structure, "A", [
      { label: "G7T", position: 7, wildType: "G" },
      { label: "N2K", position: 2, wildType: "N" },
      { label: "G7S", position: 7, wildType: "G" },
    ]);
    expect(result).toEqual({
      ok: true,
      markers: [
        {
          label: "G7T/G7S",
          sequencePosition: 7,
          resSeq: 14,
          insCode: "",
          chain: "A",
        },
        {
          label: "N2K",
          sequencePosition: 2,
          resSeq: 9,
          insCode: "",
          chain: "A",
        },
      ],
      unverified: 0,
    });
  });

  it("is all-or-nothing and names the first failing row", () => {
    // Index 18 of chain A is LEU (residue 25), not MET.
    const result = mapMutationsToResidues(structure, "A", [
      { label: "N2K", position: 2, wildType: "N" },
      { label: "M18K", position: 18, wildType: "M" },
      { label: "W3K", position: 3, wildType: "W" },
    ]);
    expect(result).toEqual({
      ok: false,
      reason: "M18K: residue 18 of chain A is LEU, expected MET",
    });
  });

  it("fails an index beyond the chain length", () => {
    const result = mapMutationsToResidues(structure, "A", [
      { label: "N2K", position: 2, wildType: "N" },
      { label: "A46K", position: 46, wildType: "A" },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/^A46K:/);
    expect(result.reason).toMatch(/46/);
    expect(result.reason).toMatch(/45 residues/);
  });

  it.each([0, -1, 2.5, Number.NaN])("fails position %s", (position) => {
    const result = mapMutationsToResidues(structure, "A", [
      { label: "X", position, wildType: "N" },
    ]);
    expect(result.ok).toBe(false);
  });

  it("fails when the chain has no residues, naming the chain", () => {
    const result = mapMutationsToResidues(structure, "Z", [
      { label: "N2K", position: 2, wildType: "N" },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/chain Z/);
  });

  it("has nothing to mark for no rows", () => {
    expect(mapMutationsToResidues(structure, "A", [])).toEqual({
      ok: true,
      markers: [],
      unverified: 0,
    });
  });
});

describe("mapMutationsToResidues on synthetic records", () => {
  const insertionPdb = pdb(
    atomLine(1, { resName: "GLY", chain: "A", resSeq: 10 }),
    atomLine(2, { resName: "SER", chain: "A", resSeq: 10, insCode: "A" }),
    atomLine(3, { resName: "THR", chain: "A", resSeq: 10, insCode: "B" }),
    atomLine(4, { resName: "LYS", chain: "A", resSeq: 11 }),
    atomLine(5, { resName: "GLY", chain: "B", resSeq: 1 }),
  );

  it("maps by index across insertion codes and reports the code", () => {
    const result = mapMutationsToResidues(insertionPdb, "A", [
      { label: "T3V", position: 3, wildType: "T" },
      { label: "K4R", position: 4, wildType: "K" },
    ]);
    expect(result).toEqual({
      ok: true,
      markers: [
        {
          label: "T3V",
          sequencePosition: 3,
          resSeq: 10,
          insCode: "B",
          chain: "A",
        },
        {
          label: "K4R",
          sequencePosition: 4,
          resSeq: 11,
          insCode: "",
          chain: "A",
        },
      ],
      unverified: 0,
    });
  });

  it("marks only the run's chain", () => {
    const result = mapMutationsToResidues(insertionPdb, "B", [
      { label: "G1A", position: 1, wildType: "G" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      markers: [{ chain: "B", resSeq: 1 }],
    });
    // Position 2 exists on chain A but not on chain B.
    expect(
      mapMutationsToResidues(insertionPdb, "B", [
        { label: "S2A", position: 2, wildType: "S" },
      ]).ok,
    ).toBe(false);
  });

  it("does not verify the wild type against a non-standard residue, and counts it as unverified", () => {
    const text = pdb(atomLine(1, { resName: "MSE", chain: "A", resSeq: 5 }));
    const result = mapMutationsToResidues(text, "A", [
      { label: "M1K", position: 1, wildType: "M" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      markers: [{ resSeq: 5 }],
      unverified: 1,
    });
  });

  it("counts a row with no wild type as unverified", () => {
    const result = mapMutationsToResidues(insertionPdb, "A", [
      { label: "1K", position: 1, wildType: "" },
      { label: "K4R", position: 4, wildType: "K" },
    ]);
    expect(result).toMatchObject({ ok: true, unverified: 1 });
  });

  describe("a HETATM residue (MSE) that shifts every later index", () => {
    // Chain A's sequence, as the pipeline read it, is N G M K K S (indices 1
    // to 6; the M is the HETATM MSE at 10). This reader skips HETATM, so it
    // sees N G K K S: from index 3 on every index lands one residue late.
    const shifted = pdb(
      atomLine(1, { resName: "ASN", chain: "A", resSeq: 8 }),
      atomLine(2, { resName: "GLY", chain: "A", resSeq: 9, altLoc: "A" }),
      atomLine(3, { resName: "GLY", chain: "A", resSeq: 9, altLoc: "B" }),
      atomLine(4, { record: "HETATM", resName: "MSE", chain: "A", resSeq: 10 }),
      atomLine(5, { resName: "LYS", chain: "A", resSeq: 11 }),
      atomLine(6, { resName: "LYS", chain: "A", resSeq: 11, insCode: "A" }),
      atomLine(7, { resName: "SER", chain: "A", resSeq: 12 }),
      atomLine(8, { resName: "ASN", chain: "B", resSeq: 8 }),
    );

    it("can pass one row by chance, on the wrong residue", () => {
      // Index 4 is the LYS at 11, but the shifted read lands on the LYS at 11A.
      expect(
        mapMutationsToResidues(shifted, "A", [
          { label: "K4R", position: 4, wildType: "K" },
        ]),
      ).toMatchObject({ ok: true, markers: [{ resSeq: 11, insCode: "A" }] });
    });

    it("is refused, with the reason, once a row the shift breaks is checked, even one that is not drawn", () => {
      const result = mapMutationsToResidues(
        shifted,
        "A",
        [
          { label: "K4R", position: 4, wildType: "K" },
          { label: "K5E", position: 5, wildType: "K" },
        ],
        1,
      );
      expect(result).toEqual({
        ok: false,
        reason: "K5E: residue 5 of chain A is SER, expected LYS",
      });
    });
  });

  it("compares the wild type case-insensitively", () => {
    const result = mapMutationsToResidues(insertionPdb, "A", [
      { label: "g1k", position: 1, wildType: "g" },
    ]);
    expect(result.ok).toBe(true);
  });
});
