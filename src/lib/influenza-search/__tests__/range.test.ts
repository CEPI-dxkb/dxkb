import { rangeBounds, rangeClause } from "../range";

describe("rangeClause", () => {
  it("uses gt for the lower bound and lt for the upper, because the Data API inverts them", () => {
    expect(rangeClause("genome_length", "1000", "2000")).toBe(
      "and(gt(genome_length,1000),lt(genome_length,2000))",
    );
  });

  it("emits one clause for a one-sided range", () => {
    expect(rangeClause("genome_length", "1000", undefined)).toBe("gt(genome_length,1000)");
    expect(rangeClause("genome_length", undefined, "2000")).toBe("lt(genome_length,2000)");
  });

  it("returns nothing, never a * bound, when neither bound is given", () => {
    expect(rangeClause("genome_length")).toBeUndefined();
    expect(rangeClause("genome_length", undefined, undefined)).toBeUndefined();
  });

  it("treats an empty or blank bound as missing", () => {
    expect(rangeClause("genome_length", "", "2000")).toBe("lt(genome_length,2000)");
    expect(rangeClause("genome_length", "1000", "  ")).toBe("gt(genome_length,1000)");
    expect(rangeClause("genome_length", "", "")).toBeUndefined();
  });

  it("keeps a bound that is already a percent-encoded RQL value as it is", () => {
    expect(rangeClause("completion_date", "2025-01-01T00%3A00%3A00Z", undefined)).toBe(
      "gt(completion_date,2025-01-01T00%3A00%3A00Z)",
    );
  });

  it("escapes a bound that would break out of its clause", () => {
    expect(rangeClause("collection_date", "2024)", undefined)).toBe("gt(collection_date,2024%29)");
  });
});

describe("rangeBounds", () => {
  it("returns rangeClause's bound clauses without AND-ing them", () => {
    expect(rangeBounds("collection_date", "2024-01", "2026-12")).toEqual([
      "gt(collection_date,2024-01)",
      "lt(collection_date,2026-12)",
    ]);
    expect(rangeBounds("collection_date", undefined, " 2026 ")).toEqual(["lt(collection_date,2026)"]);
    expect(rangeBounds("collection_date", "", "")).toEqual([]);
  });
});
