import { guardFormula } from "../formula-guard";

describe("guardFormula", () => {
  it.each([
    ["=HYPERLINK(1)", "'=HYPERLINK(1)"],
    ["+1+1", "'+1+1"],
    ["-1+1", "'-1+1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "'\r=1+1"],
  ])("prefixes %j with a quote", (text, guarded) => {
    expect(guardFormula(text)).toBe(guarded);
  });

  it.each([
    "plain",
    "",
    " =1+1",
    "A=1",
    "A\t=1",
    "1-2",
    "'=1+1",
  ])("leaves %j alone", (text) => {
    expect(guardFormula(text)).toBe(text);
  });
});
