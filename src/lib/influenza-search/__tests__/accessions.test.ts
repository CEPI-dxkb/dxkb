import { parseAccessions } from "../accessions";

describe("parseAccessions", () => {
  it("splits on whitespace, commas and semicolons, upper-cases, strips versions and dedupes", () => {
    expect(parseAccessions("cy098641.1, CY098642;cy098641\nPZ153794")).toEqual([
      "CY098641",
      "CY098642",
      "PZ153794",
    ]);
  });

  it("returns nothing for blank text", () => {
    expect(parseAccessions("")).toEqual([]);
    expect(parseAccessions(" \n\t ,; ")).toEqual([]);
  });

  it("strips only a trailing numeric version", () => {
    expect(parseAccessions("cy098641.12 ab.cd x.1.2")).toEqual(["CY098641", "AB.CD", "X.1"]);
  });

  it("keeps the first occurrence order after normalizing", () => {
    expect(parseAccessions("b1 a1.1 B1.2 a1")).toEqual(["B1", "A1"]);
  });
});
