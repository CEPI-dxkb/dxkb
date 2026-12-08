import { fiveNumber } from "../stats";

describe("fiveNumber", () => {
  it("matches pandas linear interpolation on a known series", () => {
    expect(fiveNumber([1, 2, 3, 4])).toEqual({
      lo: 1,
      q1: 1.75,
      med: 2.5,
      q3: 3.25,
      hi: 4,
      n: 4,
    });
  });

  it("keeps the true minimum and maximum, never trimming outliers to Tukey's fences", () => {
    // IQR = 3, so 1.5 x IQR fences would sit at -3 and 9.
    const box = fiveNumber([-30, 1, 2, 3, 4, 5, 90]);
    expect([box.lo, box.q1, box.q3, box.hi]).toEqual([-30, 1.5, 4.5, 90]);
  });

  it("sorts its input and leaves the caller's array alone", () => {
    const values = [4, 1, 3, 2];
    expect(fiveNumber(values).med).toBe(2.5);
    expect(values).toEqual([4, 1, 3, 2]);
  });

  it("handles an odd count, where the median is a sample", () => {
    const box = fiveNumber([5, 1, 3]);
    expect([box.lo, box.q1, box.med, box.q3, box.hi, box.n]).toEqual([
      1, 2, 3, 4, 5, 3,
    ]);
  });

  it("survives a degenerate distribution (every value equal)", () => {
    const box = fiveNumber([7, 7, 7]);
    expect([box.lo, box.q1, box.med, box.q3, box.hi]).toEqual([7, 7, 7, 7, 7]);
  });

  it("handles a single value", () => {
    expect(fiveNumber([-1.5])).toEqual({
      lo: -1.5,
      q1: -1.5,
      med: -1.5,
      q3: -1.5,
      hi: -1.5,
      n: 1,
    });
  });

  it("ignores values that are not finite numbers", () => {
    expect(fiveNumber([1, Number.NaN, 3, Number.POSITIVE_INFINITY]).n).toBe(2);
  });

  it("refuses an empty sample rather than inventing a box", () => {
    expect(() => fiveNumber([])).toThrow(RangeError);
    expect(() => fiveNumber([Number.NaN])).toThrow(RangeError);
  });
});
