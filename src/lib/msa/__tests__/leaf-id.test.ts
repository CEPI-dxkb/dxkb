import { parseLeafId } from "../leaf-id";

describe("parseLeafId", () => {
  it("reads a PATRIC feature id and its genome", () => {
    expect(parseLeafId("fig|83332.12.peg.1")).toEqual({
      kind: "feature",
      patricId: "fig|83332.12.peg.1",
      genomeId: "83332.12",
    });
  });
  it("reads a bare genome id", () => {
    expect(parseLeafId("83332.12")).toEqual({ kind: "genome", genomeId: "83332.12" });
  });
  it("reads a feature of another type", () => {
    expect(parseLeafId("fig|83332.12.rna.3")).toEqual({
      kind: "feature",
      patricId: "fig|83332.12.rna.3",
      genomeId: "83332.12",
    });
  });
  it("trims surrounding whitespace", () => {
    expect(parseLeafId("  fig|83332.12.peg.1\n")).toEqual({
      kind: "feature",
      patricId: "fig|83332.12.peg.1",
      genomeId: "83332.12",
    });
    expect(parseLeafId(" 83332.12 ")).toEqual({
      kind: "genome",
      genomeId: "83332.12",
    });
  });
  it("leaves anything else unknown", () => {
    expect(parseLeafId("sample_7")).toEqual({ kind: "unknown" });
  });
  it("leaves near-misses unknown", () => {
    expect(parseLeafId("fig|abc.peg.1")).toEqual({ kind: "unknown" });
    expect(parseLeafId("83332")).toEqual({ kind: "unknown" });
  });
});
