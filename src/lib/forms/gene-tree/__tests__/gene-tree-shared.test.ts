import {
  checkDuplicateSequence,
  checkSequenceLimit,
  maxSequences,
} from "../gene-tree-shared";

describe("checkDuplicateSequence", () => {
  const sequences = [
    { filename: "/path/file1.fasta", type: "aligned_dna_fasta" },
    { filename: "/path/file2.fasta", type: "feature_group" },
  ];

  it("returns true when the same filename and type already exist", () => {
    expect(
      checkDuplicateSequence(sequences, "/path/file1.fasta", "aligned_dna_fasta"),
    ).toBe(true);
  });

  it.each([
    {
      name: "filename matches but type differs",
      list: sequences,
      filename: "/path/file1.fasta",
      type: "feature_group",
    },
    {
      name: "filename does not exist",
      list: sequences,
      filename: "/path/new.fasta",
      type: "aligned_dna_fasta",
    },
    {
      name: "list is empty",
      list: [],
      filename: "/path/file.fasta",
      type: "aligned_dna_fasta",
    },
  ])("returns false when $name", ({ list, filename, type }) => {
    expect(checkDuplicateSequence(list, filename, type)).toBe(false);
  });
});

describe("checkSequenceLimit", () => {
  function sequences(count: number) {
    return Array.from({ length: count }, (_, i) => ({
      filename: `file${String(i)}.fasta`,
      type: "aligned_dna_fasta",
    }));
  }

  it.each([
    ["below the limit", maxSequences - 1, false],
    ["at the limit", maxSequences, true],
    ["above the limit", maxSequences + 1, true],
  ])("is %s", (_name, count, expected) => {
    expect(checkSequenceLimit(sequences(count))).toBe(expected);
  });
});
