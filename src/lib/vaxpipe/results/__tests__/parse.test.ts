import {
  parseEnergySamplesCsv,
  parseEnergySummaryCsv,
  parseFrequencyCsv,
} from "../parse";
import { ResultsParseError } from "../types";

import { fixtureName, readBranchFixture } from "./fixtures";

function parseError(run: () => unknown): ResultsParseError {
  try {
    run();
  } catch (error) {
    if (error instanceof ResultsParseError) return error;
    throw error;
  }
  throw new Error("expected a ResultsParseError");
}

describe("parseFrequencyCsv", () => {
  it("reads the real ESM frequency file", () => {
    const rows = parseFrequencyCsv(
      readBranchFixture("esm", "frequency"),
      fixtureName("esm", "frequency"),
    );
    expect(rows).toHaveLength(20);
    expect(rows[0]).toEqual({
      rank: 1,
      position: 2,
      wildType: "N",
      mutation: "K",
      count: 50,
    });
    expect(rows[12]).toEqual({
      rank: 13,
      position: 19,
      wildType: "M",
      mutation: "K",
      count: 45,
    });
  });

  it("rejects a Position below 1, naming the column and line (positions are 1-based)", () => {
    const error = parseError(() =>
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\n2,N,K,50\n0,G,L,3\n",
        "f.csv",
      ),
    );
    expect(error.file).toBe("f.csv");
    expect(error.message).toBe(
      'f.csv line 3: column "Position" must be 1 or more (got "0").',
    );
  });

  it("ranks by file order and never re-sorts", () => {
    const rows = parseFrequencyCsv(
      "Position,WildType,Mutation,Count\n9,A,K,3\n2,G,L,50\n5,C,V,3\n",
      "f.csv",
    );
    expect(rows.map((row) => [row.rank, row.position, row.count])).toEqual([
      [1, 9, 3],
      [2, 2, 50],
      [3, 5, 3],
    ]);
  });

  it("reads columns by name, whatever their order", () => {
    const rows = parseFrequencyCsv(
      "Count,Mutation,Position,WildType\n7,K,3,G\n",
      "f.csv",
    );
    expect(rows).toEqual([
      { rank: 1, position: 3, wildType: "G", mutation: "K", count: 7 },
    ]);
  });

  it("rejects a file with no data rows, naming it", () => {
    const error = parseError(() =>
      parseFrequencyCsv("Position,WildType,Mutation,Count\n", "empty_freq.csv"),
    );
    expect(error.file).toBe("empty_freq.csv");
  });

  it("names the missing column and the columns found", () => {
    const error = parseError(() =>
      parseFrequencyCsv("Position,WildType\n1,A\n", "freq.csv"),
    );
    expect(error.message).toMatch(/missing required columns: Mutation, Count/);
    expect(error.message).toMatch(/Found: Position, WildType/);
  });

  it("rejects a blank, non-numeric or infinite required number, naming file, line and column", () => {
    const blank = parseError(() =>
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\n2,N,K,50\n3,G,K,\n",
        "f.csv",
      ),
    );
    expect(blank.message).toMatch(/f\.csv/);
    expect(blank.message).toMatch(/line 3/);
    expect(blank.message).toMatch(/"Count"/);

    const nan = parseError(() =>
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\nx,N,K,50\n",
        "f.csv",
      ),
    );
    expect(nan.message).toMatch(/line 2/);
    expect(nan.message).toMatch(/"Position"/);

    const infinite = parseError(() =>
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\n2,N,K,Infinity\n",
        "f.csv",
      ),
    );
    expect(infinite.message).toMatch(/"Count"/);
  });

  it("rejects a negative or non-decimal Count, naming file, line and value", () => {
    const negative = parseError(() =>
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\n2,N,K,50\n3,G,K,-1\n",
        "f.csv",
      ),
    );
    expect(negative.file).toBe("f.csv");
    expect(negative.message).toBe(
      'f.csv line 3: column "Count" must not be negative (got "-1").',
    );

    for (const [cell, message] of [
      [
        "0x10",
        'f.csv line 2: column "Count" is not a finite number (got "0x10").',
      ],
      [
        "1e1",
        'f.csv line 2: column "Count" is not a whole number (got "1e1").',
      ],
      [
        "0b1",
        'f.csv line 2: column "Count" is not a finite number (got "0b1").',
      ],
    ] as const) {
      expect(
        parseError(() =>
          parseFrequencyCsv(
            `Position,WildType,Mutation,Count\n2,N,K,${cell}\n`,
            "f.csv",
          ),
        ).message,
      ).toBe(message);
    }
  });

  it("reads a Count of 0", () => {
    expect(
      parseFrequencyCsv(
        "Position,WildType,Mutation,Count\n2,N,K,0\n",
        "f.csv",
      )[0]?.count,
    ).toBe(0);
  });

  it("rejects a blank wild-type or mutation letter", () => {
    const error = parseError(() =>
      parseFrequencyCsv("Position,WildType,Mutation,Count\n2,,K,50\n", "f.csv"),
    );
    expect(error.message).toMatch(/"WildType"/);
  });

  it("rejects a ragged row, naming its line", () => {
    const error = parseError(() =>
      parseFrequencyCsv("Position,WildType,Mutation,Count\n2,N,K\n", "f.csv"),
    );
    expect(error.message).toMatch(/line 2/);
  });

  it("rejects a truncated file", () => {
    const text = readBranchFixture("esm", "frequency");
    const error = parseError(() =>
      parseFrequencyCsv(text.split("\n").slice(0, 1).join("\n"), "esm.csv"),
    );
    expect(error.file).toBe("esm.csv");
  });
});

describe("parseEnergySummaryCsv", () => {
  it("reads the real summary file, which has no quartile columns", () => {
    const rows = parseEnergySummaryCsv(
      readBranchFixture("esm", "summary"),
      fixtureName("esm", "summary"),
    );
    expect(rows).toHaveLength(20);
    expect(rows[0]).toEqual({
      mutationIndex: 1,
      mutation: "2A_LYS",
      n: 20,
      deltaMin: 7.363,
      deltaQ1: null,
      deltaMedian: 11.63,
      deltaQ3: null,
      deltaMax: 12.99,
      deltaMean: 10.66,
      deltaSd: 1.81,
      lowestDesign: -219.549,
      lowestControl: -226.912,
      lowestDelta: 7.363,
    });
  });

  it("reads the post-2026-09-02 column order and the quartiles by name", () => {
    const text = [
      "branch,sample,mutation_index,mutation,n,delta_min,delta_q1,delta_median,delta_q3,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "esm,3ft7,4,5A_ARG,20,1,2,3,4,5,3.5,1.2,-200,-210,1",
    ].join("\n");
    const [row] = parseEnergySummaryCsv(text, "s.csv");
    expect(row).toMatchObject({
      mutationIndex: 4,
      mutation: "5A_ARG",
      deltaMin: 1,
      deltaQ1: 2,
      deltaMedian: 3,
      deltaQ3: 4,
      deltaMax: 5,
      deltaMean: 3.5,
      deltaSd: 1.2,
    });
  });

  it("does not need the branch or sample columns", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,20,1,2,3,2,0.5,-1,-2,1",
    ].join("\n");
    expect(parseEnergySummaryCsv(text, "s.csv")).toHaveLength(1);
  });

  it("treats a blank quartile cell as absent", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_q1,delta_median,delta_q3,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,20,1,,2,,3,2,0.5,-1,-2,1",
    ].join("\n");
    const [row] = parseEnergySummaryCsv(text, "s.csv");
    expect(row.deltaQ1).toBeNull();
    expect(row.deltaQ3).toBeNull();
  });

  it.each(["delta_q1", "delta_q3"])(
    "rejects a repeated optional %s column rather than letting the last win",
    (column) => {
      const text = [
        `mutation_index,mutation,n,delta_min,${column},delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta,${column}`,
        "1,2A_LYS,20,1,2,3,4,2,0.5,-1,-2,1,9",
      ].join("\n");
      const error = parseError(() => parseEnergySummaryCsv(text, "s.csv"));
      expect(error.file).toBe("s.csv");
      expect(error.message).toBe(
        `s.csv repeats optional column: ${column}, so which one holds the values is ambiguous. Found: mutation_index, mutation, n, delta_min, ${column}, delta_median, delta_max, delta_mean, delta_sd, lowest_design, lowest_control, lowest_delta, ${column}.`,
      );
    },
  );

  it("rejects a negative n and an n that is not a decimal whole number", () => {
    const header =
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta";
    const rowWithN = (n: string) =>
      parseError(() =>
        parseEnergySummaryCsv(
          `${header}\n1,2A_LYS,${n},1,2,3,2,0.5,-1,-2,1`,
          "s.csv",
        ),
      ).message;
    expect(rowWithN("-20")).toBe(
      's.csv line 2: column "n" must not be negative (got "-20").',
    );
    expect(rowWithN("1e1")).toBe(
      's.csv line 2: column "n" is not a whole number (got "1e1").',
    );
    expect(rowWithN("0x14")).toBe(
      's.csv line 2: column "n" is not a finite number (got "0x14").',
    );
  });

  it("keeps a degenerate row (sd 0)", () => {
    const rows = parseEnergySummaryCsv(
      readBranchFixture("indes", "summary"),
      fixtureName("indes", "summary"),
    );
    expect(rows[0].mutation).toBe("40A_PHE");
    expect(rows[0].deltaSd).toBe(0);
  });

  it("names a missing required column and the columns found", () => {
    const error = parseError(() =>
      parseEnergySummaryCsv(
        "mutation_index,mutation,n\n1,2A_LYS,20\n",
        "s.csv",
      ),
    );
    expect(error.message).toMatch(/missing required columns: delta_min/);
    expect(error.message).toMatch(/Found: mutation_index, mutation, n/);
  });

  it("rejects a blank required number, naming file, line and column", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,20,1,,3,2,0.5,-1,-2,1",
    ].join("\n");
    const error = parseError(() => parseEnergySummaryCsv(text, "sum.csv"));
    expect(error.file).toBe("sum.csv");
    expect(error.message).toMatch(/line 2/);
    expect(error.message).toMatch(/"delta_median"/);
  });

  it("reads a blank delta_sd as null, which is how one design model per mutation arrives", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,1,2,2,2,2,,-1,-2,1",
    ].join("\n");
    const [row] = parseEnergySummaryCsv(text, "sum.csv");
    expect(row.deltaSd).toBeNull();
    expect(row.deltaMedian).toBe(2);
  });

  it("rejects a mutation_index below 1, naming the column and line (indexes are 1-based)", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "-1,2A_LYS,20,1,2,3,2,0.5,-1,-2,1",
    ].join("\n");
    const error = parseError(() => parseEnergySummaryCsv(text, "sum.csv"));
    expect(error.file).toBe("sum.csv");
    expect(error.message).toBe(
      'sum.csv line 2: column "mutation_index" must be 1 or more (got "-1").',
    );
  });

  it("rejects a repeated mutation_index, naming the file, the index and both lines", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,20,1,2,3,2,0.5,-1,-2,1",
      "2,5A_ARG,20,1,2,3,2,0.5,-1,-2,1",
      "1,2A_LYS,20,4,5,6,5,0.5,-1,-2,4",
    ].join("\n");
    const error = parseError(() => parseEnergySummaryCsv(text, "sum.csv"));
    expect(error.file).toBe("sum.csv");
    expect(error.message).toBe("sum.csv line 4: mutation_index 1 repeats line 2.");
  });

  it("still rejects a delta_sd that is neither blank nor a number", () => {
    const text = [
      "mutation_index,mutation,n,delta_min,delta_median,delta_max,delta_mean,delta_sd,lowest_design,lowest_control,lowest_delta",
      "1,2A_LYS,20,1,2,3,2,abc,-1,-2,1",
    ].join("\n");
    const error = parseError(() => parseEnergySummaryCsv(text, "sum.csv"));
    expect(error.message).toMatch(/"delta_sd"/);
  });
});

describe("parseEnergySamplesCsv", () => {
  it("reads the real samples file", () => {
    const rows = parseEnergySamplesCsv(
      readBranchFixture("esm", "samples"),
      fixtureName("esm", "samples"),
    );
    expect(rows).toHaveLength(400);
    expect(rows[0]).toEqual({
      mutationIndex: 1,
      mutation: "2A_LYS",
      struct: 1,
      delta: 12.16,
    });
  });

  it("does not need the score columns", () => {
    const rows = parseEnergySamplesCsv(
      "mutation_index,mutation,struct,delta\n1,2A_LYS,1,0.5\n",
      "s.csv",
    );
    expect(rows).toEqual([
      { mutationIndex: 1, mutation: "2A_LYS", struct: 1, delta: 0.5 },
    ]);
  });

  it("names a missing required column", () => {
    const error = parseError(() =>
      parseEnergySamplesCsv(
        "mutation_index,mutation,struct\n1,2A_LYS,1\n",
        "s.csv",
      ),
    );
    expect(error.message).toMatch(/missing required column: delta/);
  });

  it("rejects a mutation_index below 1, naming the column and line, but reads a struct of 0", () => {
    const error = parseError(() =>
      parseEnergySamplesCsv(
        "mutation_index,mutation,struct,delta\n1,2A_LYS,0,0.5\n0,2A_LYS,1,0.5\n",
        "s.csv",
      ),
    );
    expect(error.file).toBe("s.csv");
    expect(error.message).toBe(
      's.csv line 3: column "mutation_index" must be 1 or more (got "0").',
    );
  });

  it("rejects a non-numeric delta, naming the line", () => {
    const error = parseError(() =>
      parseEnergySamplesCsv(
        "mutation_index,mutation,struct,delta\n1,2A_LYS,1,0.5\n1,2A_LYS,2,oops\n",
        "s.csv",
      ),
    );
    expect(error.message).toMatch(/line 3/);
    expect(error.message).toMatch(/"delta"/);
  });
});
