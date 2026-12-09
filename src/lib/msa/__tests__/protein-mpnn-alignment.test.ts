import { proteinMpnnAlignmentPath } from "../protein-mpnn-alignment";

describe("proteinMpnnAlignmentPath", () => {
  it("returns null when no entry is an alignment", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/u@bvbrc/home/Jobs/.run/stdout.txt", "txt"],
        ["/u@bvbrc/home/Jobs/.run/1ABC_report.html", "html"],
      ]),
    ).toBeNull();
  });

  it("returns null for an empty list", () => {
    expect(proteinMpnnAlignmentPath([])).toBeNull();
  });

  it("ignores a .fa file under seqs/ (the design sequences, not the alignment)", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/u@bvbrc/home/Jobs/.run/seqs/1ABC.fa", "feature_protein_fasta"],
      ]),
    ).toBeNull();
  });

  it("returns the path of a seqs/<name>.fasta entry", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/u@bvbrc/home/Jobs/.run/seqs/1ABC.fasta", "aligned_protein_fasta"],
      ]),
    ).toBe("/u@bvbrc/home/Jobs/.run/seqs/1ABC.fasta");
  });

  it("returns the first match when several entries qualify", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/u@bvbrc/home/Jobs/.run/seqs/1ABC.fa", "feature_protein_fasta"],
        ["/u@bvbrc/home/Jobs/.run/seqs/1ABC.fasta", "aligned_protein_fasta"],
        ["/u@bvbrc/home/Jobs/.run/seqs/2DEF.fasta", "aligned_protein_fasta"],
      ]),
    ).toBe("/u@bvbrc/home/Jobs/.run/seqs/1ABC.fasta");
  });

  it("matches a path whose seqs/ folder sits one level deeper (out/seqs/)", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/u@bvbrc/home/Jobs/.run/out/seqs/my model.fasta", "aligned_protein_fasta"],
      ]),
    ).toBe("/u@bvbrc/home/Jobs/.run/out/seqs/my model.fasta");
  });

  it("does not match a .fasta file whose folder is not seqs", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/x/other/1ABC.fasta", "aligned_protein_fasta"],
        ["/x/myseqs/1ABC.fasta", "aligned_protein_fasta"],
        ["/x/seqs-old/1ABC.fasta", "aligned_protein_fasta"],
      ]),
    ).toBeNull();
  });

  it("does not match a .fasta file nested below seqs/", () => {
    expect(
      proteinMpnnAlignmentPath([
        ["/x/seqs/sub/1ABC.fasta", "aligned_protein_fasta"],
      ]),
    ).toBeNull();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "/x/seqs/1ABC.fasta"],
    ["an object", { 0: "/x/seqs/1ABC.fasta" }],
    ["a number", 3],
  ])("returns null when the input is %s, not an array", (_name, input) => {
    expect(proteinMpnnAlignmentPath(input)).toBeNull();
  });

  it("skips entries that are not arrays or whose first element is not a string", () => {
    expect(
      proteinMpnnAlignmentPath([
        null,
        undefined,
        "/x/seqs/1ABC.fasta",
        { 0: "/x/seqs/1ABC.fasta" },
        [],
        [42, "aligned_protein_fasta"],
        [null, "aligned_protein_fasta"],
        [["/x/seqs/1ABC.fasta"], "aligned_protein_fasta"],
      ]),
    ).toBeNull();
  });

  it("keeps looking past a malformed entry", () => {
    expect(
      proteinMpnnAlignmentPath([
        [42, "aligned_protein_fasta"],
        "/x/seqs/skipped.fasta",
        ["/x/seqs/1ABC.fasta", "aligned_protein_fasta"],
      ]),
    ).toBe("/x/seqs/1ABC.fasta");
  });
});
