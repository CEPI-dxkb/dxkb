import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  type GeoColorScale,
  geoBorderFor,
  geoNoDataFill,
  geoStepFills,
  isUsaTopoName,
  lookupCountryCount,
  makeGeoColorScale,
  resolveCountryDataKey,
} from "@/components/organisms/geo-distribution/color-scale";

describe("makeGeoColorScale", () => {
  // Shaped like Influenza A's US states: fifty with 5K–115K genomes and one with 8.
  const states = [
    8,
    ...Array.from({ length: 50 }, (_, index) => 5000 + index * 2200),
  ];

  it("fills a region without genomes as no data", () => {
    const scale = makeGeoColorScale(states);
    expect(scale.fill(0)).toBe(geoNoDataFill);
    expect(scale.fill(-5)).toBe(geoNoDataFill);
    expect(scale.fill(Number.NaN)).toBe(geoNoDataFill);
  });

  it("has no steps for a view without data", () => {
    const scale = makeGeoColorScale([0, 0]);
    expect(scale.steps).toEqual([]);
    expect(scale.max).toBe(0);
    expect(scale.fill(10)).toBe(geoNoDataFill);
  });

  it("uses all seven steps, bounded at rounded quantiles of the counts", () => {
    const scale = makeGeoColorScale(states);

    expect(scale.steps).toEqual(
      [8, 19000, 34000, 50000, 66000, 81000, 97000].map(
        (from, index) => ({ from, fill: geoStepFills[index] }),
      ),
    );
    expect(scale.max).toBe(112800);
  });

  it("puts about as many regions in each step", () => {
    const scale = makeGeoColorScale(states);
    const perStep = geoStepFills.map(
      (fill) => states.filter((count) => scale.fill(count) === fill).length,
    );
    expect(Math.max(...perStep) - Math.min(...perStep)).toBeLessThanOrEqual(1);
  });

  it("starts a step at its bound", () => {
    const scale = makeGeoColorScale(states);
    expect(scale.fill(18999)).toBe(geoStepFills[0]);
    expect(scale.fill(19000)).toBe(geoStepFills[1]);
    expect(scale.fill(1_000_000)).toBe(geoStepFills[6]);
  });

  it("spreads fewer distinct counts across the ramp, darkest for the most", () => {
    expect(makeGeoColorScale([3, 3, 3]).steps).toEqual([
      { from: 3, fill: geoStepFills[6] },
    ]);
    expect(makeGeoColorScale([1, 1, 1, 1, 100]).steps).toEqual([
      { from: 1, fill: geoStepFills[0] },
      { from: 43, fill: geoStepFills[6] },
    ]);
  });

  function expectRisingStepsWithinMax({ steps, max }: GeoColorScale) {
    for (let index = 1; index < steps.length; index += 1) {
      expect(steps[index].from).toBeGreaterThan(steps[index - 1].from);
    }
    expect(steps.at(-1)?.from).toBeLessThanOrEqual(max);
  }

  it("gives the most genomes a step of their own when every quantile ties", () => {
    const scale = makeGeoColorScale([1, 1, 1, 1, 1, 1, 1, 100]);

    expect(scale.steps).toEqual([
      { from: 1, fill: geoStepFills[0] },
      { from: 100, fill: geoStepFills[6] },
    ]);
    expectRisingStepsWithinMax(scale);
    expect(scale.fill(1)).not.toBe(scale.fill(100));
    expect(scale.fill(99)).toBe(geoStepFills[0]);
    expect(scale.fill(100)).toBe(geoStepFills[6]);
  });

  it("starts that step at the most genomes, not at their rounded count", () => {
    const scale = makeGeoColorScale([1, 1, 1, 1, 1, 1, 1, 105]);

    expect(scale.steps.map((step) => step.from)).toEqual([1, 105]);
    expectRisingStepsWithinMax(scale);
    expect(scale.fill(105)).toBe(geoStepFills[6]);
  });

  it("merges a step no region reaches into the one below", () => {
    expect(makeGeoColorScale([1, 3]).steps).toEqual([
      { from: 1, fill: geoStepFills[0] },
      { from: 3, fill: geoStepFills[6] },
    ]);
    expect(makeGeoColorScale([5197, 5197, 5300]).steps).toEqual([
      { from: 5197, fill: geoStepFills[0] },
      { from: 5300, fill: geoStepFills[6] },
    ]);
    expect(makeGeoColorScale([1, 2, 100]).steps).toEqual([
      { from: 1, fill: geoStepFills[0] },
      { from: 2, fill: geoStepFills[3] },
      { from: 72, fill: geoStepFills[6] },
    ]);
  });

  /** Each step the legend shows holds at least one of `counts`. */
  function expectEveryStepInUse(counts: readonly number[]) {
    const { steps } = makeGeoColorScale(counts);
    const unused = steps.filter(({ from }, index) => {
      const to = steps.at(index + 1)?.from ?? Infinity;
      return !counts.some((count) => count >= from && count < to);
    });
    expect(unused).toEqual([]);
  }

  it("puts a region in every step of any view of up to three regions", () => {
    const values = [1, 2, 3, 5, 9, 17, 43, 105, 999, 5197, 5300, 112800];
    for (const [i, a] of values.entries()) {
      for (const [j, b] of values.slice(i).entries()) {
        expectEveryStepInUse([a, b]);
        for (const c of values.slice(i + j)) expectEveryStepInUse([a, b, c]);
      }
    }
  });
});

describe("geoBorderFor", () => {
  it.each(geoStepFills.map((fill, index) => ({ fill, step: index + 1 })))(
    "draws $fill with the border of its own step",
    ({ fill, step }) => {
      expect(geoBorderFor(fill)).toBe(`var(--geo-border-${String(step)})`);
    },
  );

  it("draws the no-data fill with the no-data border", () => {
    expect(geoBorderFor(geoNoDataFill)).toBe("var(--geo-border-no-data)");
  });

  it("falls back to the no-data border for a fill it does not know", () => {
    expect(geoBorderFor("var(--geo-step-8)")).toBe("var(--geo-border-no-data)");
    expect(geoBorderFor("#ffffff")).toBe("var(--geo-border-no-data)");
    expect(geoBorderFor("")).toBe("var(--geo-border-no-data)");
  });
});

describe("the map's color ramps in globals.css", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

  function ramp(selector: string): { lightness: number; chroma: number }[] {
    const start = css.indexOf(`${selector} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    const block = css.slice(start, css.indexOf("}", start));
    return [...block.matchAll(/--geo-step-\d: oklch\(([\d.]+) ([\d.]+) [\d.]+\)/g)].map(
      ([, lightness, chroma]) => ({
        lightness: Number(lightness),
        chroma: Number(chroma),
      }),
    );
  }

  it.each(["bacteria", "viruses", "fungi", "all"])(
    "steps %s's lightness evenly one way in each theme",
    (accent) => {
      const light = ramp(`[data-geo-accent="${accent}"]`);
      const dark = ramp(`[data-theme$="-dark"] [data-geo-accent="${accent}"]`);
      expect(light).toHaveLength(geoStepFills.length);
      expect(dark).toHaveLength(geoStepFills.length);
      for (let index = 1; index < geoStepFills.length; index += 1) {
        expect(light[index - 1].lightness - light[index].lightness).toBeCloseTo(0.09);
        expect(dark[index].lightness - dark[index - 1].lightness).toBeCloseTo(0.09);
      }
    },
  );

  it("keeps no data a neutral gray in each theme", () => {
    for (const selector of ["[data-geo-accent]", '[data-theme$="-dark"] [data-geo-accent]']) {
      const start = css.indexOf(`${selector} {`);
      expect(css.slice(start, css.indexOf("}", start))).toMatch(
        /--geo-no-data: oklch\([\d.]+ 0 0\);/,
      );
    }
  });
});

describe("lookupCountryCount", () => {
  const data = {
    USA: 260,
    Italy: 188,
    Czechia: 12,
    Eswatini: 3,
  };

  it("matches direct names", () => {
    expect(lookupCountryCount("Italy", data)).toBe(188);
  });

  it("matches via alias when TopoJSON name differs from API name", () => {
    expect(lookupCountryCount("United States of America", data)).toBe(260);
    expect(lookupCountryCount("Czech Republic", data)).toBe(12);
    expect(lookupCountryCount("eSwatini", data)).toBe(3);
  });

  it("falls back to normalized comparison for stray punctuation", () => {
    expect(lookupCountryCount("italy ", data)).toBe(188);
  });

  it("returns 0 when no match exists", () => {
    expect(lookupCountryCount("Atlantis", data)).toBe(0);
  });

  it("skips zero-valued direct matches in favor of aliases", () => {
    expect(lookupCountryCount("United States of America", { ...data, "United States of America": 0 })).toBe(260);
  });
});

describe("resolveCountryDataKey", () => {
  const data = { USA: 260, Italy: 188 };

  it("returns the direct key when present", () => {
    expect(resolveCountryDataKey("Italy", data)).toBe("Italy");
  });

  it("returns the alias key when the topo name differs", () => {
    expect(resolveCountryDataKey("United States of America", data)).toBe("USA");
  });

  it("falls back to normalized comparison for stray punctuation or case, returning the data's own key", () => {
    const punctuated = { ...data, "Guinea-Bissau": 4 };

    expect(resolveCountryDataKey("italy ", punctuated)).toBe("Italy");
    expect(resolveCountryDataKey("Guinea Bissau", punctuated)).toBe(
      "Guinea-Bissau",
    );
    // The key the hover reads meta by names the same country the count came from.
    expect(lookupCountryCount("Guinea Bissau", punctuated)).toBe(
      punctuated["Guinea-Bissau"],
    );
  });

  it("returns null when no match exists", () => {
    expect(resolveCountryDataKey("Atlantis", data)).toBeNull();
  });
});

describe("isUsaTopoName", () => {
  it("matches all three USA aliases", () => {
    expect(isUsaTopoName("United States of America")).toBe(true);
    expect(isUsaTopoName("United States")).toBe(true);
    expect(isUsaTopoName("USA")).toBe(true);
  });

  it("rejects other countries", () => {
    expect(isUsaTopoName("Canada")).toBe(false);
    expect(isUsaTopoName("Mexico")).toBe(false);
  });
});
