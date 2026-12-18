import {
  partitionNarrowingTaxa,
  suggestNarrowingTaxa,
} from "../narrowing-taxa";

const rows = [
  { taxon_id: 2559587, taxon_name: "Riboviria", genomes: 15036514 },
  { taxon_id: 10482, taxon_name: "Varidnaviria", genomes: 106328 },
  { taxon_id: 12333, taxon_name: "unclassified bacterial viruses", genomes: 36065 },
  { taxon_id: 99, taxon_name: "Polydnaviridae", genomes: 0 },
  { taxon_id: "bad", taxon_name: "No id", genomes: 5 },
  { taxon_id: 7, taxon_name: "No count" },
  { taxon_id: 0, taxon_name: "Zero", genomes: 5 },
  { taxon_id: "000", taxon_name: "Zeros", genomes: 5 },
  { taxon_id: 8, taxon_name: "", genomes: 5 },
  { taxon_id: 9, genomes: 5 },
];

describe("partitionNarrowingTaxa", () => {
  it("splits at the limit and keeps the server's order", () => {
    expect(partitionNarrowingTaxa(rows, 150000)).toEqual({
      selectable: [
        { taxonId: "10482", taxonName: "Varidnaviria", genomes: 106328 },
        { taxonId: "12333", taxonName: "unclassified bacterial viruses", genomes: 36065 },
      ],
      tooLarge: [
        { taxonId: "2559587", taxonName: "Riboviria", genomes: 15036514 },
      ],
    });
  });

  it("does not re-sort rows that arrive in ascending genome order", () => {
    expect(
      partitionNarrowingTaxa(
        [
          { taxon_id: 12333, taxon_name: "Small", genomes: 36065 },
          { taxon_id: 10482, taxon_name: "Larger", genomes: 106328 },
        ],
        150000,
      ).selectable.map((taxon) => taxon.taxonId),
    ).toEqual(["12333", "10482"]);
  });

  it("counts a taxon exactly at the limit as selectable", () => {
    expect(
      partitionNarrowingTaxa(
        [{ taxon_id: 1, taxon_name: "A", genomes: 150000 }],
        150000,
      ).selectable,
    ).toHaveLength(1);
  });

  it("drops taxa with no genomes and rows without a usable id, name or count", () => {
    const { selectable, tooLarge } = partitionNarrowingTaxa(rows, 150000);
    const kept = [...selectable, ...tooLarge].map((taxon) => taxon.taxonId);
    expect(kept).toEqual(["10482", "12333", "2559587"]);
    for (const dropped of ["99", "bad", "7", "0", "000", "8", "9"]) {
      expect(selectable.map((taxon) => taxon.taxonId)).not.toContain(dropped);
      expect(tooLarge.map((taxon) => taxon.taxonId)).not.toContain(dropped);
    }
  });
});

describe("suggestNarrowingTaxa", () => {
  const popular = [
    { taxon_id: 11118, taxon_name: "Coronaviridae", genomes: 9505158 },
    { taxon_id: 2697049, taxon_name: "Severe acute respiratory syndrome coronavirus 2", genomes: 9429989 },
    { taxon_id: 3052464, taxon_name: "Orthoflavivirus denguei", genomes: 62653 },
    { taxon_id: 3052462, taxon_name: "Orthoebolavirus zairense", genomes: 3982 },
    { taxon_id: 3052310, taxon_name: "Mammarenavirus lassaense", genomes: 2889 },
    { taxon_id: 3048459, taxon_name: "Orthoflavivirus zikaense", genomes: 3429 },
    { taxon_id: 11244, taxon_name: "Pneumoviridae", genomes: 96441 },
    { taxon_id: 424242, taxon_name: "Not a featured virus", genomes: 90000 },
  ];
  const children = [
    { taxon_id: 2559587, taxon_name: "Riboviria", genomes: 15036514 },
    { taxon_id: 10482, taxon_name: "Varidnaviria", genomes: 106328 },
  ];

  it("offers featured pathogens first, by size, under their familiar names", () => {
    const { selectable } = suggestNarrowingTaxa(popular, children, 150000);
    expect(selectable.map((taxon) => taxon.taxonName)).toEqual([
      "Dengue virus",
      "Ebola virus",
      "Zika virus",
      "Lassa virus",
      "Pneumoviridae",
    ]);
  });

  it("lists featured taxa over the limit as too large, pathogens first, and skips unfeatured rows", () => {
    const { tooLarge, selectable } = suggestNarrowingTaxa(popular, children, 150000);
    expect(tooLarge.map((taxon) => taxon.taxonName)).toEqual([
      "SARS-CoV-2",
      "Coronaviridae",
    ]);
    expect(selectable.some((taxon) => taxon.taxonId === "424242")).toBe(false);
  });

  it("falls back to the scope's own children when too few featured taxa fit", () => {
    const { selectable, tooLarge } = suggestNarrowingTaxa(
      popular.slice(0, 3),
      children,
      150000,
    );
    expect(selectable.map((taxon) => taxon.taxonName)).toEqual([
      "Dengue virus",
      "Varidnaviria",
    ]);
    expect(tooLarge.map((taxon) => taxon.taxonName)).toEqual([
      "SARS-CoV-2",
      "Coronaviridae",
      "Riboviria",
    ]);
  });

  it("offers a scope's children alone when none of the featured viruses are inside it", () => {
    expect(suggestNarrowingTaxa([], children, 150000)).toEqual(
      partitionNarrowingTaxa(children, 150000),
    );
  });
});
