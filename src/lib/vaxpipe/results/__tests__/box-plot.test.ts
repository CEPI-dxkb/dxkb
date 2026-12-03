import {
  boxPlotYDomain,
  boxedRows,
  medianSampleCount,
  rowMedianDelta,
  yDomainPadding,
} from "../box-plot";
import type { BoxStats, BranchMutationRow } from "../types";

function box(lo: number, hi: number): Pick<BoxStats, "lo" | "hi"> {
  return { lo, hi };
}

type SampleRow = Pick<BranchMutationRow, "energy" | "box">;

function rowWithN(n: number | null): SampleRow {
  return {
    energy: n === null ? null : ({ n } as BranchMutationRow["energy"]),
    box: null,
  };
}

describe("boxPlotYDomain", () => {
  it("spans the whiskers and pads 8% of the span on both ends", () => {
    const [low, high] = boxPlotYDomain([box(-3, 1), box(-2, 0.5)]);

    // span -3..1 is 4, so 0.32 of padding
    expect(low).toBeCloseTo(-3 - 4 * yDomainPadding);
    expect(high).toBeCloseTo(1 + 4 * yDomainPadding);
    expect(yDomainPadding).toBe(0.08);
  });

  it("includes zero when every value is positive", () => {
    const [low, high] = boxPlotYDomain([box(5, 9), box(6, 12)]);

    // span 0..12, padded 0.96
    expect(low).toBeCloseTo(-12 * yDomainPadding);
    expect(high).toBeCloseTo(12 * (1 + yDomainPadding));
    expect(low).toBeLessThan(0);
  });

  it("includes zero when every value is negative", () => {
    const [low, high] = boxPlotYDomain([box(-9, -5), box(-12, -6)]);

    expect(low).toBeCloseTo(-12 * (1 + yDomainPadding));
    expect(high).toBeCloseTo(12 * yDomainPadding);
    expect(high).toBeGreaterThan(0);
  });

  it("keeps a visible span when every value is zero", () => {
    const [low, high] = boxPlotYDomain([box(0, 0)]);

    expect(low).toBeLessThan(0);
    expect(high).toBeGreaterThan(0);
  });

  it("falls back to a span around zero when there are no boxes", () => {
    const [low, high] = boxPlotYDomain([]);

    expect(low).toBeLessThan(0);
    expect(high).toBeGreaterThan(0);
  });
});

describe("medianSampleCount", () => {
  it("is the median n over the rows with energy, not the first row's", () => {
    // Row 0 has n 5; the median of 5, 20, 20, 20, 30 is 20.
    const rows = [5, 20, 20, 30, 20].map(rowWithN);

    expect(medianSampleCount(rows)).toBe(20);
  });

  it("ignores a row without energy", () => {
    const rows = [rowWithN(null), rowWithN(10), rowWithN(null), rowWithN(30)];

    expect(medianSampleCount(rows)).toBe(20);
  });

  it("averages the two middle counts of an even number of rows", () => {
    expect(medianSampleCount([rowWithN(19), rowWithN(20)])).toBe(19.5);
  });

  it("is null when no row has energy", () => {
    expect(medianSampleCount([rowWithN(null)])).toBeNull();
    expect(medianSampleCount([])).toBeNull();
  });

  it("does not reorder the caller's rows", () => {
    const rows = [30, 10, 20].map(rowWithN);

    medianSampleCount(rows);

    expect(rows.map((row) => row.energy?.n)).toEqual([30, 10, 20]);
  });
});

describe("boxedRows", () => {
  it("keeps the rows with a box, in order, and narrows their type", () => {
    const withBox = { rank: 1, box: { lo: 0, q1: 0, med: 0, q3: 0, hi: 0, n: 3 } };
    const withoutBox = { rank: 2, box: null };
    const another = { rank: 3, box: { lo: 1, q1: 2, med: 3, q3: 4, hi: 5, n: 3 } };

    const kept = boxedRows([withBox, withoutBox, another]);

    expect(kept.map((row) => row.rank)).toEqual([1, 3]);
    expect(kept[1].box.med).toBe(3);
  });
});

describe("rowMedianDelta", () => {
  const energy = { deltaMedian: 2.5 } as NonNullable<BranchMutationRow["energy"]>;
  const boxed = { lo: 0, q1: 1, med: 1.75, q3: 3, hi: 4, n: 20 };

  it("is the box's median, the figure the chart draws", () => {
    expect(rowMedianDelta({ energy, box: boxed })).toBe(1.75);
    expect(rowMedianDelta({ energy: null, box: boxed })).toBe(1.75);
  });

  it("falls back to the energy row's own median for a row with no box", () => {
    expect(rowMedianDelta({ energy, box: null })).toBe(2.5);
  });

  it("keeps a median of 0 rather than falling through to the energy row", () => {
    expect(
      rowMedianDelta({ energy, box: { ...boxed, med: 0 } }),
    ).toBe(0);
  });

  it("is null for a row with no energy data at all", () => {
    expect(rowMedianDelta({ energy: null, box: null })).toBeNull();
  });
});
