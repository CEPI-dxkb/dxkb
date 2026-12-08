import {
  cleanFastaText,
  fastaPreviewMaxChars,
  previewFastaText,
} from "@/lib/fasta-text";

describe("cleanFastaText", () => {
  it("keeps records with sequence and counts residues", () => {
    const result = cleanFastaText(">a one\nACGT\nAC\n>b two\nGGG\n");
    expect(result).toEqual({
      text: ">a one\nACGT\nAC\n>b two\nGGG\n",
      recordCount: 2,
      residueCount: 9,
      droppedCount: 0,
    });
  });

  it("drops a header-only record (mixed protein response)", () => {
    const result = cleanFastaText(">cds\nMKV\n>rrna\n>pseudo\n\n>cds2\nMA\n");
    expect(result.text).toBe(">cds\nMKV\n>cds2\nMA\n");
    expect(result.recordCount).toBe(2);
    expect(result.droppedCount).toBe(2);
  });

  it("handles a trailing header with no newline and an empty body", () => {
    expect(cleanFastaText(">x")).toEqual({
      text: "",
      recordCount: 0,
      residueCount: 0,
      droppedCount: 1,
    });
    expect(cleanFastaText("")).toEqual({
      text: "",
      recordCount: 0,
      residueCount: 0,
      droppedCount: 0,
    });
  });

  it("ignores CRLF line endings when counting residues", () => {
    expect(cleanFastaText(">a\r\nAC\r\nGT\r\n").residueCount).toBe(4);
  });
});

describe("previewFastaText", () => {
  it("returns short text whole", () => {
    expect(previewFastaText(">a\nAC\n", 100)).toEqual({
      preview: ">a\nAC\n",
      truncated: false,
      shownRecords: 1,
      lastRecordCut: false,
    });
  });

  it("cuts at the last record boundary within the limit", () => {
    const text = ">a\nAAAA\n>b\nCCCC\n>c\nGGGG\n";
    const result = previewFastaText(text, 15);
    expect(result.preview).toBe(">a\nAAAA\n>b\nCCCC\n");
    expect(result.truncated).toBe(true);
    expect(result.shownRecords).toBe(2);
    expect(result.lastRecordCut).toBe(false);
  });

  it("cuts a single oversized record at a line boundary", () => {
    const text = `>a\n${"ACGT\n".repeat(10)}`;
    const result = previewFastaText(text, 20);
    expect(result.truncated).toBe(true);
    // The last whole line within 20 characters ends at 18.
    expect(result.preview).toBe(">a\n" + "ACGT\n".repeat(3));
    expect(result.lastRecordCut).toBe(true);
  });

  it("cuts inside a sequence line when the header is the only line in range", () => {
    const text = `>a\n${"A".repeat(100)}\n`;
    const result = previewFastaText(text, 20);
    expect(result.truncated).toBe(true);
    expect(result.preview).toBe(text.slice(0, 20));
    expect(result.preview).toContain("AAAA");
    expect(result.shownRecords).toBe(1);
    expect(result.lastRecordCut).toBe(true);
  });

  it("shows a text one character past the limit whole when that character is its final newline", () => {
    const text = `>a\n${"A".repeat(17)}\n`;
    expect(text.length).toBe(21);
    expect(previewFastaText(text, 20)).toEqual({
      preview: text,
      truncated: false,
      shownRecords: 1,
      lastRecordCut: false,
    });
  });

  it("cuts at the limit when the text has no newline at all", () => {
    const text = `>${"x".repeat(50)}`;
    expect(previewFastaText(text, 20)).toEqual({
      preview: text.slice(0, 20),
      truncated: true,
      shownRecords: 1,
      lastRecordCut: true,
    });
  });

  it("exports a 1 MB default", () => {
    expect(fastaPreviewMaxChars).toBe(1_000_000);
  });
});
