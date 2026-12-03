import type { BlastTableRow } from "@/components/blast/blast-hits-table";
import {
  filterHitRows,
  hitFacetDefinitions,
  hitFacets,
  lookedUpFacetFields,
  normalizeKeyword,
  type HitFilters,
} from "../blast-hit-filters";

function rowOf(overrides: Partial<BlastTableRow> = {}): BlastTableRow {
  return {
    key: "q1\tfig|1.1.peg.1",
    queryId: "q1",
    subjectId: "fig|1.1.peg.1",
    isFeatureId: true,
    featureId: null,
    genomeId: "1.1",
    genomeName: "Escherichia coli",
    product: "DNA polymerase III subunit beta",
    gene: "dnaN",
    refseqLocusTag: "b3701",
    alignLength: 100,
    subjectLength: 100,
    identityPercent: 100,
    queryCoverPercent: 100,
    subjectCoverPercent: 100,
    bitScore: 200,
    evalue: 0,
    isPending: false,
    ...overrides,
  };
}

/** Five hits that differ in every facet; `keys` of the filtered result are the assertions' currency. */
const rows: BlastTableRow[] = [
  rowOf({ key: "r1" }),
  rowOf({
    key: "r2",
    subjectId: "fig|2.1.peg.2",
    genomeId: "2.1",
    product: "Elongation factor Tu",
    gene: "tufA",
    refseqLocusTag: "b3339",
    identityPercent: 97.5,
    evalue: 1e-120,
  }),
  rowOf({
    key: "r3",
    queryId: "q2",
    subjectId: "fig|3.1.peg.3",
    genomeId: "3.1",
    genomeName: "Salmonella enterica",
    gene: "dnaN",
    refseqLocusTag: "STM3836",
    identityPercent: 92,
    evalue: 3e-60,
  }),
  rowOf({
    key: "r4",
    queryId: "q2",
    subjectId: "fig|4.1.peg.4",
    genomeId: null,
    genomeName: null,
    product: null,
    gene: null,
    refseqLocusTag: null,
    identityPercent: 85,
    evalue: 1e-20,
  }),
  rowOf({
    key: "r5",
    queryId: "q3",
    subjectId: "NP_000001.1",
    isFeatureId: false,
    genomeId: "5.1",
    genomeName: "Bacillus subtilis",
    product: "Hypothetical protein",
    gene: null,
    refseqLocusTag: null,
    identityPercent: 70,
    evalue: 1e-5,
  }),
];

function keysOf(kept: readonly BlastTableRow[]): string[] {
  return kept.map((row) => row.key);
}

function counts(
  facets: ReturnType<typeof hitFacets>,
  field: string,
): Record<string, number> {
  return Object.fromEntries(
    (facets[field] ?? []).map((bucket) => [String(bucket.value), bucket.count]),
  );
}

describe("normalizeKeyword", () => {
  it("trims and lower-cases", () => {
    expect(normalizeKeyword("  DnaN \n")).toBe("dnan");
  });

  it("turns blank text into the empty keyword", () => {
    expect(normalizeKeyword("")).toBe("");
    expect(normalizeKeyword(" \t\n ")).toBe("");
  });
});

describe("hitFacetDefinitions and lookedUpFacetFields", () => {
  it("define the toolbar's facets: Query, Genome, Product, Identity and E value", () => {
    expect(hitFacetDefinitions).toEqual([
      { field: "queryId", label: "Query" },
      { field: "genomeName", label: "Genome" },
      { field: "product", label: "Product" },
      { field: "identity", label: "Identity" },
      { field: "evalue", label: "E value" },
    ]);
  });

  it("name only the facets that wait for the Data API lookup: Genome and Product", () => {
    expect([...lookedUpFacetFields].sort()).toEqual(["genomeName", "product"]);
    const defined = hitFacetDefinitions.map(({ field }) => field);
    for (const field of lookedUpFacetFields) {
      expect(defined).toContain(field);
    }
  });
});

describe("filterHitRows", () => {
  describe("with no keyword and no filters", () => {
    it("keeps every row, in order", () => {
      expect(keysOf(filterHitRows(rows, "", {}))).toEqual([
        "r1",
        "r2",
        "r3",
        "r4",
        "r5",
      ]);
    });

    it("keeps the same row objects and does not change its input", () => {
      const copy = [...rows];
      const kept = filterHitRows(rows, "", {});
      expect(kept).toHaveLength(rows.length);
      kept.forEach((row, index) => {
        expect(row).toBe(rows[index]);
      });
      expect(rows).toEqual(copy);
    });

    it("treats a blank keyword, and filters with no values, as no narrowing", () => {
      expect(keysOf(filterHitRows(rows, "  \t ", {}))).toHaveLength(5);
      expect(
        keysOf(filterHitRows(rows, "", { queryId: [], genomeName: [] })),
      ).toHaveLength(5);
    });

    it("returns nothing for no rows", () => {
      expect(filterHitRows([], "dnan", { queryId: ["q1"] })).toEqual([]);
    });
  });

  describe("keyword", () => {
    it("matches the query id", () => {
      expect(keysOf(filterHitRows(rows, "q3", {}))).toEqual(["r5"]);
    });

    it("matches the subject id", () => {
      expect(keysOf(filterHitRows(rows, "fig|2.1", {}))).toEqual(["r2"]);
      expect(keysOf(filterHitRows(rows, "NP_000001", {}))).toEqual(["r5"]);
    });

    it("matches the genome id, the genome name and the product", () => {
      expect(keysOf(filterHitRows(rows, "5.1", {}))).toEqual(["r5"]);
      expect(keysOf(filterHitRows(rows, "salmonella", {}))).toEqual(["r3"]);
      expect(keysOf(filterHitRows(rows, "elongation", {}))).toEqual(["r2"]);
    });

    it("matches the gene and the RefSeq locus tag", () => {
      expect(keysOf(filterHitRows(rows, "tufa", {}))).toEqual(["r2"]);
      expect(keysOf(filterHitRows(rows, "stm3836", {}))).toEqual(["r3"]);
      expect(keysOf(filterHitRows(rows, "dnan", {}))).toEqual(["r1", "r3"]);
    });

    it("ignores case, and leading and trailing whitespace", () => {
      expect(keysOf(filterHitRows(rows, "  SALMONELLA ENTERICA\n", {}))).toEqual([
        "r3",
      ]);
      expect(keysOf(filterHitRows(rows, "DnaN", {}))).toEqual(["r1", "r3"]);
    });

    it("matches part of a word", () => {
      expect(keysOf(filterHitRows(rows, "polymerase", {}))).toEqual([
        "r1",
        "r3",
      ]);
    });

    it("does not read the scores, nor join one column's end to the next one's start", () => {
      // 97.5 is an identity, 200 a bit score: neither is text a row shows as a name or an id.
      expect(filterHitRows(rows, "97.5", {})).toEqual([]);
      expect(filterHitRows(rows, "200", {})).toEqual([]);
      // r1's query id ends "q1" and its subject id starts "fig|": the columns stay apart.
      expect(filterHitRows(rows, "q1fig", {})).toEqual([]);
    });

    it("skips a column with no value, and finds nothing for text no row has", () => {
      expect(keysOf(filterHitRows(rows, "null", {}))).toEqual([]);
      expect(filterHitRows(rows, "no such thing", {})).toEqual([]);
    });
  });

  describe("filters", () => {
    it("filters by query", () => {
      expect(keysOf(filterHitRows(rows, "", { queryId: ["q2"] }))).toEqual([
        "r3",
        "r4",
      ]);
    });

    it("filters by genome", () => {
      expect(
        keysOf(filterHitRows(rows, "", { genomeName: ["Escherichia coli"] })),
      ).toEqual(["r1", "r2"]);
    });

    it("filters by product", () => {
      expect(
        keysOf(
          filterHitRows(rows, "", { product: ["Hypothetical protein"] }),
        ),
      ).toEqual(["r5"]);
    });

    it("treats a row with no name as the empty value", () => {
      expect(keysOf(filterHitRows(rows, "", { genomeName: [""] }))).toEqual([
        "r4",
      ]);
      expect(keysOf(filterHitRows(rows, "", { product: [""] }))).toEqual(["r4"]);
    });

    it("keeps a row that has any of a facet's picked values", () => {
      expect(
        keysOf(filterHitRows(rows, "", { queryId: ["q1", "q3"] })),
      ).toEqual(["r1", "r2", "r5"]);
    });

    it("keeps only a row that passes every facet picked", () => {
      expect(
        keysOf(
          filterHitRows(rows, "", {
            queryId: ["q1"],
            product: ["Elongation factor Tu"],
          }),
        ),
      ).toEqual(["r2"]);
      expect(
        filterHitRows(rows, "", { queryId: ["q3"], genomeName: [""] }),
      ).toEqual([]);
    });

    it("combines the keyword with the filters", () => {
      expect(
        keysOf(filterHitRows(rows, "dnan", { queryId: ["q2"] })),
      ).toEqual(["r3"]);
    });

    it("keeps table order, not the order the values were picked in", () => {
      expect(
        keysOf(filterHitRows(rows, "", { queryId: ["q3", "q2", "q1"] })),
      ).toEqual(["r1", "r2", "r3", "r4", "r5"]);
    });
  });

  describe("banded identity", () => {
    function identityKeys(percentages: number[], band: string): number[] {
      const banded = percentages.map((identityPercent, index) =>
        rowOf({ key: String(index), identityPercent }),
      );
      return filterHitRows(banded, "", { identity: [band] }).map((row) =>
        Number(row.key),
      );
    }

    const percentages = [100, 99.99, 99, 95, 94.99, 90, 89.99, 80, 79.99, 0];

    it("puts only 100 in the 100% band", () => {
      expect(identityKeys(percentages, "100%").map((i) => percentages[i])).toEqual([
        100,
      ]);
    });

    it("95–99% runs from 95 up to, not including, 100", () => {
      expect(identityKeys(percentages, "95–99%").map((i) => percentages[i])).toEqual(
        [99.99, 99, 95],
      );
    });

    it("90–94% runs from 90 up to, not including, 95", () => {
      expect(identityKeys(percentages, "90–94%").map((i) => percentages[i])).toEqual(
        [94.99, 90],
      );
    });

    it("80–89% runs from 80 up to, not including, 90", () => {
      expect(identityKeys(percentages, "80–89%").map((i) => percentages[i])).toEqual(
        [89.99, 80],
      );
    });

    it("Below 80% takes everything under 80, 0 included, and a value that is not a number", () => {
      expect(identityKeys(percentages, "Below 80%").map((i) => percentages[i])).toEqual(
        [79.99, 0],
      );
      expect(identityKeys([Number.NaN], "Below 80%")).toEqual([0]);
    });

    it("gives every row exactly one band", () => {
      const bands = ["100%", "95–99%", "90–94%", "80–89%", "Below 80%"];
      const seen = bands.flatMap((band) => identityKeys(percentages, band));
      expect(seen.sort((a, b) => a - b)).toEqual(
        percentages.map((_, index) => index),
      );
    });

    it("can pick two bands at once", () => {
      expect(
        keysOf(filterHitRows(rows, "", { identity: ["100%", "Below 80%"] })),
      ).toEqual(["r1", "r5"]);
    });
  });

  describe("banded E value", () => {
    function evalueKeys(evalues: number[], band: string): number[] {
      const banded = evalues.map((evalue, index) =>
        rowOf({ key: String(index), evalue }),
      );
      return filterHitRows(banded, "", { evalue: [band] }).map((row) =>
        Number(row.key),
      );
    }

    const evalues = [
      0,
      Number.MIN_VALUE,
      1e-101,
      1e-100,
      1e-51,
      1e-50,
      1e-11,
      1e-10,
      0.5,
      10,
    ];

    it("puts only exactly 0 in the 0 band", () => {
      expect(evalueKeys(evalues, "0").map((i) => evalues[i])).toEqual([0]);
    });

    it("Below 1e-100 is strictly below 1e-100, so 1e-100 itself is in the next band", () => {
      expect(evalueKeys(evalues, "Below 1e-100").map((i) => evalues[i])).toEqual([
        Number.MIN_VALUE,
        1e-101,
      ]);
    });

    it("1e-100 to 1e-50 includes 1e-100 and excludes 1e-50", () => {
      expect(evalueKeys(evalues, "1e-100 to 1e-50").map((i) => evalues[i])).toEqual(
        [1e-100, 1e-51],
      );
    });

    it("1e-50 to 1e-10 includes 1e-50 and excludes 1e-10", () => {
      expect(evalueKeys(evalues, "1e-50 to 1e-10").map((i) => evalues[i])).toEqual(
        [1e-50, 1e-11],
      );
    });

    it("1e-10 or more takes 1e-10 and everything above, and a value that is not finite", () => {
      expect(evalueKeys(evalues, "1e-10 or more").map((i) => evalues[i])).toEqual([
        1e-10,
        0.5,
        10,
      ]);
      expect(evalueKeys([Number.POSITIVE_INFINITY], "1e-10 or more")).toEqual([0]);
      expect(evalueKeys([Number.NaN], "1e-10 or more")).toEqual([0]);
    });

    it("gives every row exactly one band", () => {
      const bands = [
        "0",
        "Below 1e-100",
        "1e-100 to 1e-50",
        "1e-50 to 1e-10",
        "1e-10 or more",
      ];
      const seen = bands.flatMap((band) => evalueKeys(evalues, band));
      expect(seen.sort((a, b) => a - b)).toEqual(
        evalues.map((_, index) => index),
      );
    });

    it("filters the fixture rows by band", () => {
      expect(keysOf(filterHitRows(rows, "", { evalue: ["0"] }))).toEqual(["r1"]);
      expect(
        keysOf(filterHitRows(rows, "", { evalue: ["Below 1e-100"] })),
      ).toEqual(["r2"]);
      expect(
        keysOf(filterHitRows(rows, "", { evalue: ["1e-50 to 1e-10"] })),
      ).toEqual(["r4"]);
    });
  });
});

describe("hitFacets", () => {
  function valuesOf(
    facets: ReturnType<typeof hitFacets>,
    field: string,
  ): (string | number | boolean)[] {
    return (facets[field] ?? []).map((bucket) => bucket.value);
  }

  it("has one list of buckets for each defined facet", () => {
    expect(Object.keys(hitFacets(rows, "", {})).sort()).toEqual(
      hitFacetDefinitions.map(({ field }) => field).sort(),
    );
  });

  it("counts every row once under each facet when nothing is narrowed", () => {
    const facets = hitFacets(rows, "", {});
    expect(counts(facets, "queryId")).toEqual({ q1: 2, q2: 2, q3: 1 });
    expect(counts(facets, "genomeName")).toEqual({
      "Escherichia coli": 2,
      "": 1,
      "Salmonella enterica": 1,
      "Bacillus subtilis": 1,
    });
    expect(counts(facets, "product")).toEqual({
      "DNA polymerase III subunit beta": 2,
      "Elongation factor Tu": 1,
      "": 1,
      "Hypothetical protein": 1,
    });
    expect(counts(facets, "identity")).toEqual({
      "100%": 1,
      "95–99%": 1,
      "90–94%": 1,
      "80–89%": 1,
      "Below 80%": 1,
    });
    expect(counts(facets, "evalue")).toEqual({
      "0": 1,
      "Below 1e-100": 1,
      "1e-100 to 1e-50": 1,
      "1e-50 to 1e-10": 1,
      "1e-10 or more": 1,
    });
  });

  it("is empty under every facet for no rows", () => {
    const facets = hitFacets([], "", {});
    for (const { field } of hitFacetDefinitions) {
      expect(facets[field]).toEqual([]);
    }
  });

  describe("bucket order", () => {
    it("lists names by count, then alphabetically, with the empty value among them", () => {
      const facets = hitFacets(rows, "", {});
      expect(valuesOf(facets, "queryId")).toEqual(["q1", "q2", "q3"]);
      expect(valuesOf(facets, "product")).toEqual([
        "DNA polymerase III subunit beta",
        "",
        "Elongation factor Tu",
        "Hypothetical protein",
      ]);
    });

    it("lists bands best first whatever their counts, and leaves out a band no row is in", () => {
      const lowFirst = [
        rowOf({ key: "a", identityPercent: 70, evalue: 1e-5 }),
        rowOf({ key: "b", identityPercent: 70, evalue: 1e-5 }),
        rowOf({ key: "c", identityPercent: 100, evalue: 0 }),
      ];
      const facets = hitFacets(lowFirst, "", {});
      expect(facets.identity).toEqual([
        { value: "100%", count: 1 },
        { value: "Below 80%", count: 2 },
      ]);
      expect(facets.evalue).toEqual([
        { value: "0", count: 1 },
        { value: "1e-10 or more", count: 2 },
      ]);
    });
  });

  describe("with a keyword", () => {
    it("counts only the rows the keyword keeps, under every facet", () => {
      const facets = hitFacets(rows, "  DNAN ", {});
      expect(counts(facets, "queryId")).toEqual({ q1: 1, q2: 1 });
      expect(counts(facets, "genomeName")).toEqual({
        "Escherichia coli": 1,
        "Salmonella enterica": 1,
      });
      expect(counts(facets, "identity")).toEqual({ "100%": 1, "90–94%": 1 });
    });

    it("is empty under every facet when the keyword keeps nothing", () => {
      const facets = hitFacets(rows, "no such thing", {});
      for (const { field } of hitFacetDefinitions) {
        expect(facets[field]).toEqual([]);
      }
    });
  });

  describe("with filters", () => {
    it("counts the other facets over the rows the filter keeps", () => {
      const facets = hitFacets(rows, "", { queryId: ["q2"] });
      expect(counts(facets, "genomeName")).toEqual({
        "Salmonella enterica": 1,
        "": 1,
      });
      expect(counts(facets, "product")).toEqual({
        "DNA polymerase III subunit beta": 1,
        "": 1,
      });
      expect(counts(facets, "identity")).toEqual({
        "90–94%": 1,
        "80–89%": 1,
      });
    });

    it("leaves a facet's own filter out of its counts, so a second value stays pickable", () => {
      const facets = hitFacets(rows, "", { queryId: ["q2"] });
      expect(counts(facets, "queryId")).toEqual({ q1: 2, q2: 2, q3: 1 });
    });

    it("applies every other facet's filter to a facet's counts", () => {
      const facets = hitFacets(rows, "", {
        queryId: ["q1"],
        genomeName: ["Escherichia coli"],
      });
      // queryId and genomeName each count over the rows the *other* one keeps.
      expect(counts(facets, "queryId")).toEqual({ q1: 2 });
      expect(counts(facets, "genomeName")).toEqual({ "Escherichia coli": 2 });
      expect(counts(facets, "product")).toEqual({
        "DNA polymerase III subunit beta": 1,
        "Elongation factor Tu": 1,
      });
    });

    it("narrows by a band filter too", () => {
      const facets = hitFacets(rows, "", { identity: ["Below 80%"] });
      expect(counts(facets, "queryId")).toEqual({ q3: 1 });
      // Identity's own counts ignore its own filter.
      expect(counts(facets, "identity")).toEqual({
        "100%": 1,
        "95–99%": 1,
        "90–94%": 1,
        "80–89%": 1,
        "Below 80%": 1,
      });
    });

    it("combines the keyword with the filters", () => {
      const facets = hitFacets(rows, "dnan", { queryId: ["q2"] });
      expect(counts(facets, "queryId")).toEqual({ q1: 1, q2: 1 });
      expect(counts(facets, "genomeName")).toEqual({ "Salmonella enterica": 1 });
    });

    it("does not narrow for a filter with no values", () => {
      expect(hitFacets(rows, "", { queryId: [], product: [] })).toEqual(
        hitFacets(rows, "", {}),
      );
    });

    it("gives each pickable value a count that matches the rows picking it would keep", () => {
      const filters: HitFilters = { queryId: ["q2"] };
      const facets = hitFacets(rows, "", filters);
      for (const { field } of hitFacetDefinitions) {
        for (const bucket of facets[field] ?? []) {
          const kept = filterHitRows(rows, "", {
            ...filters,
            [field]: [String(bucket.value)],
          });
          expect(kept).toHaveLength(bucket.count);
        }
      }
    });
  });
});
