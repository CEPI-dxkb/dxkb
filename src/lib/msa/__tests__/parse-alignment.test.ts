import {
  AlignmentParseError,
  parseAlignment,
  parseAlignmentResult,
} from "../parse-alignment";

describe("parseAlignment", () => {
  it("reads records, ids, descriptions and wrapped sequence lines", () => {
    const text = ">a first seq\nAC-\nGT-\n>b\nACGTT-\n";
    const alignment = parseAlignment(text);
    expect(alignment.records).toEqual([
      { id: "a", description: "first seq", sequence: "AC-GT-" },
      { id: "b", description: "", sequence: "ACGTT-" },
    ]);
    expect(alignment.length).toBe(6);
  });

  it("accepts CRLF and blank lines", () => {
    const alignment = parseAlignment(">a\r\nAC\r\n\r\n>b\r\nAG\r\n");
    expect(alignment.records.map((record) => record.sequence)).toEqual(["AC", "AG"]);
  });

  it("detects nucleotides and proteins from the residues", () => {
    expect(parseAlignment(">a\nACGT-N\n>b\nAC-TUN\n").alphabet).toBe("dna");
    expect(parseAlignment(">a\nMKV-LL\n>b\nMKVQLL\n").alphabet).toBe("protein");
  });

  it("rejects an empty file", () => {
    expect(() => parseAlignment("  \n")).toThrow("The alignment file is empty.");
  });

  it("rejects text that does not start with a header", () => {
    expect(() => parseAlignment("ACGT\n>a\nAC\n")).toThrow(
      'The alignment file is not FASTA: it must start with a ">" header line.',
    );
  });

  it("rejects a record with no residues", () => {
    expect(() => parseAlignment(">a\n>b\nAC\n")).toThrow(
      'Sequence "a" has no residues.',
    );
  });

  it("rejects duplicate ids", () => {
    expect(() => parseAlignment(">a\nAC\n>a\nAG\n")).toThrow(
      'Sequence id "a" appears more than once.',
    );
  });

  it("rejects unequal lengths and names the first offender", () => {
    expect(() => parseAlignment(">a\nACGT\n>b\nAC\n")).toThrow(
      'Sequences are not aligned: "b" has 2 columns but "a" has 4.',
    );
  });

  it("throws AlignmentParseError", () => {
    expect(() => parseAlignment("")).toThrow(AlignmentParseError);
  });

  it("names the record whose header has no id", () => {
    expect(() => parseAlignment(">a\nAC\n>b\nAG\n>\nAT\n")).toThrow(
      "Record 3 has no sequence id.",
    );
    expect(() => parseAlignment(">\nAC\n")).toThrow(
      "Record 1 has no sequence id.",
    );
  });

  it("takes the id up to the first whitespace, tab or space, and the rest as the description", () => {
    expect(parseAlignment(">a\tfirst seq\nAC\n").records).toEqual([
      { id: "a", description: "first seq", sequence: "AC" },
    ]);
    expect(parseAlignment(">a  first\tseq \nAC\n").records[0]).toEqual({
      id: "a",
      description: "first\tseq",
      sequence: "AC",
    });
  });

  it("ignores a space after the '>'", () => {
    expect(parseAlignment("> a desc\nAC\n").records).toEqual([
      { id: "a", description: "desc", sequence: "AC" },
    ]);
  });

  describe("alphabet detection", () => {
    it("reads lowercase nucleotides as DNA", () => {
      expect(parseAlignment(">a\nacgt-n\n>b\nac-tun\n").alphabet).toBe("dna");
    });

    it("keeps a protein with X and * residues a protein", () => {
      expect(parseAlignment(">a\nMKVX-L*\n>b\nMKVXQL*\n").alphabet).toBe(
        "protein",
      );
    });

    it("counts only A, C, G, T, U and N as nucleotides, so ambiguity codes weigh against DNA", () => {
      // R, Y, K, M, S, W, B, D, H and V are IUPAC nucleotide codes, but the
      // detector does not count them: a few in a long alignment stay DNA...
      expect(parseAlignment(`>a\n${"ACGT".repeat(25)}RY\n`).alphabet).toBe(
        "dna",
      );
      // ...exactly 90% nucleotides is still DNA...
      expect(parseAlignment(">a\nACGTACGTAR\n").alphabet).toBe("dna");
      // ...and past 10% ambiguity codes the alignment is called a protein.
      expect(parseAlignment(">a\nACGTACGTRY\n").alphabet).toBe("protein");
      expect(parseAlignment(">a\nACGTRYKMSW\n").alphabet).toBe("protein");
    });

    it("calls an alignment with no residues but gaps a protein", () => {
      expect(parseAlignment(">a\n---\n>b\n...\n").alphabet).toBe("protein");
    });
  });

  it("parses a large wrapped alignment (2000 rows x 5000 columns)", () => {
    const rowCount = 2000;
    const columns = 5000;
    const wrapped = "ACGT"
      .repeat(columns / 4)
      .match(/.{1,100}/g)
      ?.join("\n");
    const text = Array.from(
      { length: rowCount },
      (_, index) => `>seq${String(index)} synthetic row\n${wrapped ?? ""}\n`,
    ).join("");

    const alignment = parseAlignment(text);

    expect(alignment.records).toHaveLength(rowCount);
    expect(alignment.length).toBe(columns);
    expect(alignment.alphabet).toBe("dna");
  });
});

describe("parseAlignmentResult", () => {
  it("returns the alignment on success and the message on failure", () => {
    const ok = parseAlignmentResult(">a\nAC\n");
    expect(ok).toEqual(expect.objectContaining({ ok: true }));
    expect(parseAlignmentResult("")).toEqual({
      ok: false,
      message: "The alignment file is empty.",
    });
  });
});
