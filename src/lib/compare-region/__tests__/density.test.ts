import type { CompareRegionRow } from "../contract";
import {
  densitySpecs,
  labelWidthFor,
  plotWidthFor,
} from "../density";
import { measureFigure } from "../figure-frame";
import { layoutCompareRegion } from "../layout";
import rows10 from "./fixtures/rows-10.json";
import rows20 from "./fixtures/rows-20.json";
import rows50 from "./fixtures/rows-50.json";

const { comfortable, compact } = densitySpecs;

describe("densitySpecs", () => {
  it("sizes Comfortable rows roomier than Compact ones", () => {
    for (const key of [
      "geneHeight",
      "overlapHeight",
      "blastHeight",
      "headLength",
      "speciesSize",
      "strainSize",
    ] as const) {
      expect(comfortable[key], key).toBeGreaterThan(compact[key]);
    }
    expect(comfortable.restingRibbons).not.toBe(compact.restingRibbons);
    expect(comfortable.rowTint).not.toBe(compact.rowTint);

    const layout = layoutCompareRegion(rows10.rows as CompareRegionRow[]);
    expect(measureFigure(layout, comfortable).height).toBeGreaterThan(
      measureFigure(layout, compact).height,
    );
  });
});

describe("labelWidthFor", () => {
  it.each([
    [699, 208, 176],
    [700, 238, 204],
    [1099, 238, 204],
    [1100, 280, 232],
  ])("gives a %i px card a %i / %i px label column", (width, wide, narrow) => {
    expect(labelWidthFor(comfortable, width)).toBe(wide);
    expect(labelWidthFor(compact, width)).toBe(narrow);
  });
});

describe("plotWidthFor", () => {
  it("gives the plot the rest of the card", () => {
    expect(plotWidthFor(comfortable, 900)).toBe(662);
    expect(plotWidthFor(compact, 900)).toBe(696);
    expect(plotWidthFor(comfortable, 1440)).toBe(1160);
    expect(plotWidthFor(compact, 1440)).toBe(1208);
  });

  it("never narrows the plot below the floor, so a narrow card scrolls sideways", () => {
    expect(plotWidthFor(comfortable, 300)).toBe(420);
    expect(
      labelWidthFor(comfortable, 300) + plotWidthFor(comfortable, 300),
    ).toBe(628);
    expect(labelWidthFor(compact, 300) + plotWidthFor(compact, 300)).toBe(596);
  });
});

describe("figure heights for real answers", () => {
  it.each([
    [10, 614, 400, rows10.rows],
    [20, 1298, 822, rows20.rows],
    [50, 2942, 1884, rows50.rows],
  ])(
    "draws %i genomes %i px tall in Comfortable and %i px in Compact",
    (count, comfortableHeight, compactHeight, rows) => {
      const layout = layoutCompareRegion(rows as CompareRegionRow[]);
      expect(layout.rows).toHaveLength(count);
      expect(measureFigure(layout, comfortable).height).toBe(comfortableHeight);
      expect(measureFigure(layout, compact).height).toBe(compactHeight);
    },
  );
});
