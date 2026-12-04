import { labelStride } from "../chart-parts";

// Both charts' plots are about 560 to 570 units wide, with padding 0.2, so a
// band's step is the plot width over (rows + 0.2).
function stepFor(rows: number, plotWidth = 568): number {
  return plotWidth / (rows + 0.2);
}

describe("labelStride", () => {
  it("labels every mark while each rotated label has room", () => {
    expect(labelStride(stepFor(1))).toBe(1);
    expect(labelStride(stepFor(20))).toBe(1);
    expect(labelStride(stepFor(28))).toBe(1);
  });

  it("labels every other mark at the form's 50-mutation limit, in either chart", () => {
    expect(labelStride(stepFor(50))).toBe(2);
    expect(labelStride(stepFor(50, 560))).toBe(2);
    // From about 30 rows a label no longer fits beside its neighbour.
    expect(labelStride(stepFor(32))).toBe(2);
  });

  it("spaces the labels further apart as the bands narrow", () => {
    // 14 units across the slant over a 3-unit step: 14 / (3 × sin 45°) ≈ 6.6.
    expect(labelStride(3)).toBe(7);
  });

  it("labels every mark for a step that is not a positive number", () => {
    expect(labelStride(0)).toBe(1);
    expect(labelStride(-4)).toBe(1);
    expect(labelStride(Number.NaN)).toBe(1);
  });
});
