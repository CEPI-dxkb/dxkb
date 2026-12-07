import { focusRow, mirroredRow } from "@/test-helpers/compare-region";
import { densitySpecs } from "../density";
import { buildChartModel } from "../families";
import { isOffPlot, placeGlyph } from "../glyph-placement";
import { trackScale } from "../ruler";
import { estimateTextWidth } from "../text-measure";

const plotWidth = 674;
const measure = estimateTextWidth;
const model = buildChartModel(
  [focusRow, mirroredRow],
  densitySpecs.comfortable,
);
const { spec } = model;

describe("isOffPlot", () => {
  it("keeps a span within a pixel of the plot, whichever way it runs", () => {
    expect(isOffPlot(-5, -1, 100)).toBe(false);
    expect(isOffPlot(-1, -5, 100)).toBe(false);
    expect(isOffPlot(-5, -1.1, 100)).toBe(true);
    expect(isOffPlot(-1.1, -5, 100)).toBe(true);
    expect(isOffPlot(101, 120, 100)).toBe(false);
    expect(isOffPlot(101.1, 120, 100)).toBe(true);
    expect(isOffPlot(-50, 150, 100)).toBe(false);
  });

  it("takes a wider margin for a line (the focus line keeps 2 px)", () => {
    expect(isOffPlot(-2, -2, 100, 2)).toBe(false);
    expect(isOffPlot(-2.1, -2.1, 100, 2)).toBe(true);
    expect(isOffPlot(102, 102, 100, 2)).toBe(false);
    expect(isOffPlot(102.1, 102.1, 100, 2)).toBe(true);
  });
});

describe("placeGlyph", () => {
  it("places every glyph as its kind, box, path and label say", () => {
    const x = trackScale(
      model.layout.domain,
      { scaleX: 1, translateX: 0 },
      plotWidth,
    );
    // Literal placements (Comfortable, a 674 px plot): they are not rebuilt
    // from the helpers `placeGlyph` calls, so a drift in any one of them fails.
    const expected = [
      [
        {
          kind: "gene",
          d: "M33.7,48.5Q33.7,46 36.2,46L125.8,46Q127.8,46 129.1,47.5L134,53.1Q134.8,54 134,54.9L129.1,60.5Q127.8,62 125.8,62L36.2,62Q33.7,62 33.7,59.5Z",
          label: null,
        },
        {
          kind: "gene",
          d: "M303.3,48.5Q303.3,46 305.8,46L395.4,46Q397.4,46 398.7,47.5L403.6,53.1Q404.4,54 403.6,54.9L398.7,60.5Q397.4,62 395.4,62L305.8,62Q303.3,62 303.3,59.5Z",
          label: { text: "Focus protein", x: 350.35, y: 57.5, quiet: false },
        },
        {
          kind: "blast",
          d: "M305.8,65H401.9Q404.4,65 404.4,67.5V67.5Q404.4,70 401.9,70H305.8Q303.3,70 303.3,67.5V67.5Q303.3,65 305.8,65Z",
          label: null,
        },
      ],
      [
        {
          kind: "gene",
          d: "M303.3,100.5Q303.3,98 305.8,98L395.4,98Q397.4,98 398.7,99.5L403.6,105.1Q404.4,106 403.6,106.9L398.7,112.5Q397.4,114 395.4,114L305.8,114Q303.3,114 303.3,111.5Z",
          label: { text: "Focus homolog", x: 350.35, y: 109.5, quiet: false },
        },
      ],
    ];
    const placements = model.layout.rows.map((placed, rowIndex) =>
      placed.features.map((item) =>
        placeGlyph(spec, model.frame.rows[rowIndex], item, x, plotWidth, measure),
      ),
    );
    expect(placements).toEqual(expected);
  });

  it("skips a glyph further off the plot than its reach", () => {
    const x = trackScale(
      model.layout.domain,
      { scaleX: 2.25, translateX: -421.25 },
      plotWidth,
    );
    const rowFrame = model.frame.rows[0];
    const [upstream, focusGene] = model.layout.rows[0].features;
    const place = (item: typeof upstream, reach?: number) =>
      placeGlyph(spec, rowFrame, item, x, plotWidth, measure, reach);
    expect(place(upstream)).toBeNull();
    expect(place(upstream, 100)).toBeNull();
    expect(place(upstream, 117)).toEqual(
      expect.objectContaining({ kind: "gene" }),
    );
    expect(place(upstream, Infinity)).not.toBeNull();
    expect(place(focusGene)).not.toBeNull();
  });
});
