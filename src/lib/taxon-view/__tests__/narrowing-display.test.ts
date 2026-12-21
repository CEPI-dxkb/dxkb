import {
  barShare,
  groupNarrowingTaxa,
  overLimitPill,
  overLimitRow,
  percentOfLimit,
} from "../narrowing-display";

const limit = 150000;

describe("overLimitPill", () => {
  it("keeps one decimal under 10× and rounds from there", () => {
    expect(overLimitPill(225000, limit)).toBe("1.5×");
    expect(overLimitPill(13501461, limit)).toBe("90×");
    expect(overLimitPill(1500000, limit)).toBe("10×");
  });
});

describe("overLimitRow", () => {
  it("shows two decimals just over the limit, one up to 10×, none after", () => {
    expect(overLimitRow(152516, limit)).toBe("1.02×");
    expect(overLimitRow(278932, limit)).toBe("1.86×");
    expect(overLimitRow(450000, limit)).toBe("3.0×");
    expect(overLimitRow(9429989, limit)).toBe("63×");
  });
});

describe("percentOfLimit", () => {
  it("rounds to a whole percent", () => {
    expect(percentOfLimit(142577, limit)).toBe(95);
    expect(percentOfLimit(75000, limit)).toBe(50);
  });
});

describe("barShare", () => {
  it("is linear up to the limit and never under a visible sliver", () => {
    expect(barShare(75000, limit)).toBe(50);
    expect(barShare(150000, limit)).toBe(100);
    expect(barShare(10, limit)).toBe(2);
  });

  it("puts a taxon over the limit on a log scale that tops out at 100× the limit", () => {
    expect(barShare(152516, limit)).toBe(2);
    expect(barShare(1500000, limit)).toBe(50);
    expect(barShare(limit * 500, limit)).toBe(100);
  });
});

describe("groupNarrowingTaxa", () => {
  it("splits featured pathogens from other families and lists what is over the limit last", () => {
    const groups = groupNarrowingTaxa({
      selectable: [
        { taxonId: "3431302", taxonName: "Hepatitis B virus", genomes: 142577 },
        { taxonId: "10482", taxonName: "Varidnaviria", genomes: 106328 },
      ],
      tooLarge: [
        { taxonId: "2559587", taxonName: "Riboviria", genomes: 15036514 },
      ],
    });
    expect(groups.map((group) => group.id)).toEqual([
      "pathogens",
      "families",
      "tooLarge",
    ]);
    expect(groups[0]).toMatchObject({
      label: "Pathogens",
      column: "Pathogen",
      genomes: 142577,
    });
    expect(groups[2]).toMatchObject({
      label: "Too large",
      column: "Still over the limit",
    });
  });

  it("leaves out a group with no taxa", () => {
    const groups = groupNarrowingTaxa({
      selectable: [
        { taxonId: "10482", taxonName: "Varidnaviria", genomes: 106328 },
      ],
      tooLarge: [],
    });
    expect(groups.map((group) => group.id)).toEqual(["families"]);
  });
});
