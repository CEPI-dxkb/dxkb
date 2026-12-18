import { rowDecimal, rowInteger, rowText } from "../row-values";

describe("row value coercers", () => {
  it.each([
    ["a blank string", "  ", undefined, undefined, undefined],
    ["a numeric string", "12", "12", 12, 12],
    ["a fractional number", 1.5, undefined, undefined, 1.5],
    ["NaN", Number.NaN, undefined, undefined, undefined],
  ])("reads %s", (_case, value, text, integer, decimal) => {
    expect(rowText(value)).toBe(text);
    expect(rowInteger(value)).toBe(integer);
    expect(rowDecimal(value)).toBe(decimal);
  });
});
