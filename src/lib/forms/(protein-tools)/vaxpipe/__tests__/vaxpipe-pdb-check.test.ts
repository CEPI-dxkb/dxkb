import { describe, expect, it, vi } from "vitest";

import { analyzeVaxpipePdb, checkVaxpipePdbFile } from "../vaxpipe-pdb-check";

const residueNames = ["ALA", "GLY", "SER", "LEU", "VAL"] as const;

function atomLine(
  chain: string,
  residueNumber: number,
  residueName: string,
  altLoc = " ",
): string {
  // PDB fixed columns: record 1-6, serial 7-11, atom name 13-16, altLoc 17,
  // residue name 18-20, chain 22, residue number 23-26, insertion code 27.
  return (
    "ATOM  " +
    "    1" +
    " " +
    " CA " +
    altLoc +
    residueName.padStart(3) +
    " " +
    chain +
    String(residueNumber).padStart(4) +
    " " +
    "   " +
    "   0.000   0.000   0.000  1.00  0.00           C"
  );
}

function chainLines(
  chain: string,
  length: number,
  residueAt: (index: number) => string = (index) =>
    residueNames[index % residueNames.length],
): string[] {
  return Array.from({ length }, (_, index) =>
    atomLine(chain, index + 1, residueAt(index)),
  );
}

function pdb(...chains: string[][]): string {
  return [...chains.flat(), "END"].join("\n");
}

function problemOf(text: string, options: { truncated: boolean }) {
  return analyzeVaxpipePdb(text, options).problem;
}

describe("analyzeVaxpipePdb problem", () => {
  it("accepts a homotrimer", () => {
    const text = pdb(
      chainLines("A", 30),
      chainLines("B", 30),
      chainLines("C", 30),
    );
    expect(problemOf(text, { truncated: false })).toBeNull();
  });

  it("rejects mmCIF with a conversion hint", () => {
    const text = "data_3FT7\nloop_\n_atom_site.group_PDB\nATOM 1 N";
    expect(problemOf(text, { truncated: false })).toMatch(/mmCIF/);
  });

  it("rejects a file with no ATOM records", () => {
    expect(problemOf("HEADER only\nEND", { truncated: false })).toMatch(
      /ATOM/,
    );
  });

  it("rejects a single chain", () => {
    const text = pdb(chainLines("A", 45));
    expect(problemOf(text, { truncated: false })).toMatch(
      /at least two chains/i,
    );
  });

  it("requires chains A and B to both exist", () => {
    const text = pdb(chainLines("A", 45), chainLines("C", 45));
    expect(problemOf(text, { truncated: false })).toMatch(
      /chains A and B/i,
    );
  });

  it("rejects chains shorter than 10 residues", () => {
    const text = pdb(chainLines("A", 9), chainLines("B", 9));
    expect(problemOf(text, { truncated: false })).toMatch(
      /at least 10 residues/i,
    );
  });

  it("rejects chains of different length and names the lengths", () => {
    const text = pdb(chainLines("A", 45), chainLines("B", 44));
    const problem = problemOf(text, { truncated: false });
    expect(problem).toMatch(/same length/i);
    expect(problem).toContain("A: 45");
    expect(problem).toContain("B: 44");
  });

  it("lists at most four chains when many chains differ", () => {
    const text = pdb(
      chainLines("A", 58),
      chainLines("B", 58),
      chainLines("C", 58),
      chainLines("D", 201),
      chainLines("E", 201),
      chainLines("F", 201),
    );
    const problem = problemOf(text, { truncated: false });
    expect(problem).toContain("A: 58");
    expect(problem).toContain("D: 201");
    expect(problem).not.toContain("E: 201");
    expect(problem).toContain("…");
  });

  it("rejects equal-length chains below 95% identity", () => {
    const text = pdb(
      chainLines("A", 40),
      chainLines("B", 40, () => "TRP"),
    );
    const problem = problemOf(text, { truncated: false });
    expect(problem).toMatch(/identical/i);
    expect(problem).toContain("Chain B");
    expect(problem).toContain("0%");
  });

  it("rounds the reported identity down so 94.7% is not shown as 95%", () => {
    const text = pdb(
      chainLines("A", 19),
      chainLines("B", 19, (index) =>
        index === 0 ? "TRP" : residueNames[index % residueNames.length],
      ),
    );
    const problem = problemOf(text, { truncated: false });
    expect(problem).toContain("Chain B");
    expect(problem).toContain("94%");
  });

  it("reports an exact percentage, not one a float multiplication lowers", () => {
    // 0.57 * 100 is 56.99999999999999: 57 of 100 matching residues is 57%, not 56%.
    const text = pdb(
      chainLines("A", 100),
      chainLines("B", 100, (index) =>
        index < 57 ? residueNames[index % residueNames.length] : "TRP",
      ),
    );
    const problem = problemOf(text, { truncated: false });
    expect(problem).toContain("Chain B is only 57% identical");
    expect(problem).not.toContain("56%");
  });

  it("accepts a chain at exactly 95% identity", () => {
    const text = pdb(
      chainLines("A", 20),
      chainLines("B", 20, (index) =>
        index === 0 ? "TRP" : residueNames[index % residueNames.length],
      ),
    );
    expect(analyzeVaxpipePdb(text, { truncated: false })).toEqual({
      problem: null,
      summary: "2 chains · 20 residues each · 95% identical",
    });
  });

  it("counts a residue once when it has alternate locations", () => {
    const withAltLocs = pdb(
      [
        ...chainLines("A", 45),
        atomLine("A", 1, "ALA", "B"),
      ],
      chainLines("B", 45),
    );
    expect(problemOf(withAltLocs, { truncated: false })).toBeNull();
  });

  it("stops at the first MODEL", () => {
    const text = [
      ...chainLines("A", 45),
      ...chainLines("B", 45),
      "ENDMDL",
      // Without the break this third, short chain would reject the file.
      ...chainLines("C", 3),
    ].join("\n");
    expect(problemOf(text, { truncated: false })).toBeNull();
  });

  it("handles non-1-based residue numbering and ignores ANISOU records", () => {
    // The bundled 3ft7 sample numbers its residues 8..52 and carries ANISOU lines.
    const numbered = (chain: string) =>
      Array.from({ length: 45 }, (_, index) => [
        atomLine(chain, index + 8, residueNames[index % residueNames.length]),
        "ANISOU    1  CA  ALA A   8       0      0      0      0      0      0",
      ]).flat();
    expect(
      problemOf(pdb(numbered("A"), numbered("B")), {
        truncated: false,
      }),
    ).toBeNull();
  });

  it("skips the chain checks when the text was truncated but still rejects mmCIF", () => {
    expect(
      problemOf(pdb(chainLines("A", 45)), { truncated: true }),
    ).toBeNull();
    expect(
      problemOf("data_X\n_atom_site.id", { truncated: true }),
    ).toMatch(/mmCIF/);
  });
});

describe("analyzeVaxpipePdb summary", () => {
  it("reports the lowest identity, rounded down", () => {
    const text = pdb(
      chainLines("A", 40),
      chainLines("B", 40, (index) =>
        index === 0 ? "TRP" : residueNames[index % residueNames.length],
      ),
    );
    expect(analyzeVaxpipePdb(text, { truncated: false })).toEqual({
      problem: null,
      summary: "2 chains · 40 residues each · 97% identical",
    });
  });

  it("has no summary when there is a problem or the text was truncated", () => {
    expect(
      analyzeVaxpipePdb(pdb(chainLines("A", 45)), { truncated: false })
        .summary,
    ).toBeNull();
    expect(
      analyzeVaxpipePdb(pdb(chainLines("A", 45)), { truncated: true }).summary,
    ).toBeNull();
  });
});

describe("checkVaxpipePdbFile", () => {
  it("passes a valid structure and returns its summary", async () => {
    const readTextStart = vi.fn().mockResolvedValue({
      text: pdb(chainLines("A", 45), chainLines("B", 45)),
      truncated: false,
    });
    const result = await checkVaxpipePdbFile(
      { readTextStart },
      "/user@bvbrc/home/3ft7.pdb",
    );
    expect(result).toEqual({
      rejection: null,
      summary: "2 chains · 45 residues each · 100% identical",
    });
    expect(readTextStart).toHaveBeenCalledWith(
      "/user@bvbrc/home/3ft7.pdb",
      10 * 1024 * 1024,
    );
  });

  it("rejects an invalid structure with a title and the reason", async () => {
    const readTextStart = vi.fn().mockResolvedValue({
      text: pdb(chainLines("A", 45)),
      truncated: false,
    });
    const result = await checkVaxpipePdbFile({ readTextStart }, "/x.pdb");
    expect(result.summary).toBeNull();
    expect(result.rejection).toEqual(
      expect.objectContaining({ title: "Unsupported structure" }),
    );
    expect(result.rejection?.message).toMatch(/at least two chains/i);
  });

  it("keeps the real read error visible", async () => {
    const readTextStart = vi
      .fn()
      .mockRejectedValue(new Error("Workspace did not respond"));
    const result = await checkVaxpipePdbFile({ readTextStart }, "/x.pdb");
    expect(result).toEqual({
      rejection: {
        title: "Could not read the PDB file",
        message: "Workspace did not respond",
      },
      summary: null,
    });
  });

  it("condenses a very long read error and names the read for one with no message", async () => {
    const longRead = vi.fn().mockRejectedValue(new Error("x".repeat(500)));
    const emptyRead = vi.fn().mockRejectedValue(new Error(""));

    const long = await checkVaxpipePdbFile({ readTextStart: longRead }, "/x.pdb");
    const empty = await checkVaxpipePdbFile({ readTextStart: emptyRead }, "/x.pdb");

    expect(long.rejection?.message).toBe(`${"x".repeat(300)}…`);
    expect(empty.rejection?.message).toBe("Failed to read the PDB file");
  });
});
