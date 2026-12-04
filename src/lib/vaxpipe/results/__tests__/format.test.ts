import { formatCount, formatDeltaReu } from "../format";

describe("formatDeltaReu", () => {
  it("writes a real minus sign (U+2212) and two decimals for a negative", () => {
    const text = formatDeltaReu(-1.8);
    expect(text).toBe("−1.80");
    expect(text.charCodeAt(0)).toBe(0x2212);
    expect(text).not.toContain("-");
  });

  it("writes a positive without a sign", () => {
    expect(formatDeltaReu(11.63)).toBe("11.63");
    expect(formatDeltaReu(7.363)).toBe("7.36");
  });

  it("rounds to two decimals", () => {
    expect(formatDeltaReu(-0.125)).toBe("−0.13");
    expect(formatDeltaReu(2.999)).toBe("3.00");
  });

  it("shows zero without a sign, even a tiny negative that rounds to zero", () => {
    expect(formatDeltaReu(0)).toBe("0.00");
    expect(formatDeltaReu(-0)).toBe("0.00");
    expect(formatDeltaReu(-0.001)).toBe("0.00");
  });

  it("shows an em dash for null and for non-finite numbers", () => {
    expect(formatDeltaReu(null)).toBe("—");
    expect(formatDeltaReu(Number.NaN)).toBe("—");
    expect(formatDeltaReu(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("formatCount", () => {
  it("groups thousands the same way on the server and in the browser", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(50)).toBe("50");
    expect(formatCount(1234)).toBe("1,234");
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  it("shows an em dash for a number that is not finite", () => {
    expect(formatCount(Number.NaN)).toBe("—");
  });
});
