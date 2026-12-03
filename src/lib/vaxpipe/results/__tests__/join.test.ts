import { joinBranch } from "../join";
import {
  parseEnergySamplesCsv,
  parseEnergySummaryCsv,
  parseFrequencyCsv,
} from "../parse";
import type {
  EnergySampleRow,
  EnergySummaryRow,
  FrequencyRow,
  VaxpipeBranch,
} from "../types";

import { fixtureBranches, fixtureName, readBranchFixture } from "./fixtures";

interface BranchInput {
  freq: FrequencyRow[];
  summary: EnergySummaryRow[];
  samples: EnergySampleRow[];
}

function loadBranch(branch: VaxpipeBranch): BranchInput {
  return {
    freq: parseFrequencyCsv(
      readBranchFixture(branch, "frequency"),
      fixtureName(branch, "frequency"),
    ),
    summary: parseEnergySummaryCsv(
      readBranchFixture(branch, "summary"),
      fixtureName(branch, "summary"),
    ),
    samples: parseEnergySamplesCsv(
      readBranchFixture(branch, "samples"),
      fixtureName(branch, "samples"),
    ),
  };
}

function join({ freq, summary, samples }: BranchInput) {
  return joinBranch(freq, summary, samples);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

describe("joinBranch on the real 3ft7 fixtures", () => {
  it.each(fixtureBranches)(
    "joins every %s frequency row to its energy row with no mismatch",
    (branch) => {
      const { rows } = join(loadBranch(branch));
      expect(rows).toHaveLength(20);
      for (const row of rows) {
        expect(
          row.joinMismatch,
          `${branch} rank ${String(row.rank)}`,
        ).toBeNull();
        expect(row.energy, `${branch} rank ${String(row.rank)}`).not.toBeNull();
        expect(row.box, `${branch} rank ${String(row.rank)}`).not.toBeNull();
        expect(row.deltas).toHaveLength(row.energy?.n ?? -1);
      }
    },
  );

  it("builds the label and keeps the frequency fields", () => {
    const { rows } = join(loadBranch("esm"));
    expect(rows[0]).toMatchObject({
      rank: 1,
      position: 2,
      wildType: "N",
      mutation: "K",
      label: "N2K",
      count: 50,
    });
  });

  it("recomputes quartiles for files that predate delta_q1/delta_q3", () => {
    const { rows, quartilesRecomputed } = join(loadBranch("esm"));
    expect(quartilesRecomputed).toBe(true);
    for (const row of rows) {
      expect(row.boxSource).toBe("recomputed");
      const energy = row.energy;
      const box = row.box;
      if (energy === null || box === null) throw new Error("no energy");
      // Min and max are order statistics: they are exactly the tool's values.
      expect(round3(box.lo)).toBe(energy.deltaMin);
      expect(round3(box.hi)).toBe(energy.deltaMax);
      // The samples are rounded to 3 dp before the median is taken, so it can
      // differ from the tool's by about 0.001 REU.
      expect(Math.abs(box.med - energy.deltaMedian)).toBeLessThanOrEqual(0.005);
      expect(box.q1).toBeLessThanOrEqual(box.med);
      expect(box.med).toBeLessThanOrEqual(box.q3);
      expect(box.n).toBe(energy.n);
    }
  });

  it("joins the first two ESM rows to exactly these frequencies, energies and recomputed quartiles", () => {
    const { rows } = join(loadBranch("esm"));
    const [first, second] = rows;
    expect(first).toMatchObject({
      rank: 1,
      position: 2,
      wildType: "N",
      mutation: "K",
      label: "N2K",
      count: 50,
      boxSource: "recomputed",
      joinMismatch: null,
    });
    // The summary file has no delta_q1/delta_q3 column, so they are absent...
    expect(first.energy).toEqual({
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
    // ...and the box takes them from the 20 samples (linear interpolation).
    expect(first.box).toMatchObject({ lo: 7.363, hi: 12.99, n: 20 });
    expect(first.box?.q1).toBeCloseTo(9.23625, 5);
    expect(first.box?.med).toBeCloseTo(11.6305, 5);
    expect(first.box?.q3).toBeCloseTo(12.09175, 5);
    expect(first.deltas).toHaveLength(20);

    expect(second).toMatchObject({
      rank: 2,
      position: 3,
      wildType: "G",
      mutation: "K",
      label: "G3K",
      count: 50,
    });
    expect(second.energy).toMatchObject({
      mutation: "3A_LYS",
      deltaMin: 30.142,
      deltaMedian: 37.169,
      deltaMax: 43.998,
    });
    expect(second.box?.q1).toBeCloseTo(35.0595, 5);
    expect(second.box?.q3).toBeCloseTo(39.88725, 5);
  });

  it("joins the first ProteinMPNN row to N2S with its own recomputed quartiles", () => {
    const [row] = join(loadBranch("pmpnn")).rows;
    expect(row.label).toBe("N2S");
    expect(row.count).toBe(50);
    expect(row.energy?.mutation).toBe("2A_SER");
    expect(row.box).toMatchObject({ lo: 3.637, hi: 8.484, n: 20 });
    expect(row.box?.q1).toBeCloseTo(5.56925, 5);
    expect(row.box?.med).toBeCloseTo(6.168, 5);
    expect(row.box?.q3).toBeCloseTo(6.67825, 5);
  });

  it("keeps a degenerate distribution (interface design rank 1, sd 0)", () => {
    const { rows } = join(loadBranch("indes"));
    const [row] = rows;
    expect(row.label).toBe("Y40F");
    expect(row.energy?.deltaSd).toBe(0);
    expect(row.box?.lo).toBe(row.box?.hi);
    expect(row.joinMismatch).toBeNull();
  });

  it("catches a position mismatch instead of showing the wrong energy", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1 ? { ...row, mutation: "999A_LYS" } : row,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/position 999.*position 2/);
    expect(row.energy).toBeNull();
    expect(row.box).toBeNull();
    expect(row.boxSource).toBeNull();
    expect(row.deltas).toEqual([]);
    // The other rows are untouched.
    expect(join(input).rows[1].joinMismatch).toBeNull();
  });

  it("catches samples that are fewer than the summary counts, when the box would be recomputed from them", () => {
    const input = loadBranch("esm");
    input.samples = input.samples.filter(
      (sample) => !(sample.mutationIndex === 1 && sample.struct === 20),
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/hold 19 models.*counts 20/);
    expect(row.energy).toBeNull();
    expect(row.box).toBeNull();
    expect(join(input).rows[1].joinMismatch).toBeNull();
  });

  it("catches samples that repeat a model number, when the box would be recomputed from them", () => {
    const input = loadBranch("esm");
    input.samples = input.samples.map((sample) =>
      sample.mutationIndex === 1 && sample.struct === 20
        ? { ...sample, struct: 19 }
        : sample,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/repeat a model number/);
    expect(row.energy).toBeNull();
  });

  it("does not hold the samples to the summary's count when the tool's own quartiles are present", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1
        ? { ...row, deltaQ1: 9.2, deltaQ3: 12.1 }
        : row,
    );
    input.samples = input.samples.filter(
      (sample) => !(sample.mutationIndex === 1 && sample.struct === 20),
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toBeNull();
    expect(row.boxSource).toBe("summary");
  });

  it("catches a residue mismatch when the 3-letter code is a standard residue", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1 ? { ...row, mutation: "2A_ALA" } : row,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/substitutes A.*substitutes K/);
    expect(row.energy).toBeNull();
    expect(row.box).toBeNull();
  });

  it("does not call a non-standard 3-letter code a residue mismatch", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1 ? { ...row, mutation: "2A_XYZ" } : row,
    );
    input.samples = input.samples.map((row) =>
      row.mutationIndex === 1 ? { ...row, mutation: "2A_XYZ" } : row,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toBeNull();
    expect(row.energy).not.toBeNull();
  });

  it("flags a mutation token it cannot parse", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1 ? { ...row, mutation: "nonsense" } : row,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/nonsense/);
    expect(row.energy).toBeNull();
  });

  it("accepts tokens like 40A_PHE (position, chain letter, 3-letter code)", () => {
    const { rows } = join(loadBranch("indes"));
    expect(rows[0].energy?.mutation).toBe("40A_PHE");
    expect(rows[0].joinMismatch).toBeNull();
  });

  it("does not attribute samples of another mutation to a row", () => {
    const input = loadBranch("esm");
    input.samples = input.samples.map((row) =>
      row.mutationIndex === 1 && row.struct === 3
        ? { ...row, mutation: "40A_PHE" }
        : row,
    );
    const [row] = join(input).rows;
    expect(row.joinMismatch).toMatch(/40A_PHE.*2A_LYS/);
    expect(row.energy).toBeNull();
    expect(row.deltas).toEqual([]);
  });

  it("leaves a frequency row without an energy row empty and unflagged", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.filter((row) => row.mutationIndex !== 20);
    const last = join(input).rows[19];
    expect(last.energy).toBeNull();
    expect(last.box).toBeNull();
    expect(last.deltas).toEqual([]);
    expect(last.joinMismatch).toBeNull();
  });
});

describe("joinBranch quartiles", () => {
  it("prefers the summary quartiles when the file carries them", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) => ({
      ...row,
      deltaQ1: -111,
      deltaQ3: 222,
    }));
    const { rows, quartilesRecomputed } = join(input);
    expect(quartilesRecomputed).toBe(false);
    const [row] = rows;
    expect(row.boxSource).toBe("summary");
    expect(row.box).toEqual({
      lo: row.energy?.deltaMin,
      q1: -111,
      med: row.energy?.deltaMedian,
      q3: 222,
      hi: row.energy?.deltaMax,
      n: row.energy?.n,
    });
  });

  it("reports recomputation when any row was recomputed, not just the first", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) =>
      row.mutationIndex === 1 ? { ...row, deltaQ1: 1, deltaQ3: 2 } : row,
    );
    const { rows, quartilesRecomputed } = join(input);
    expect(rows[0].boxSource).toBe("summary");
    expect(rows[1].boxSource).toBe("recomputed");
    expect(quartilesRecomputed).toBe(true);
  });

  it("recomputes when only one quartile is present", () => {
    const input = loadBranch("esm");
    input.summary = input.summary.map((row) => ({ ...row, deltaQ1: 1 }));
    const { rows, quartilesRecomputed } = join(input);
    expect(rows[0].boxSource).toBe("recomputed");
    expect(quartilesRecomputed).toBe(true);
  });

  it("has no box when there are no quartiles and no samples", () => {
    const input = loadBranch("esm");
    input.samples = [];
    const { rows, quartilesRecomputed } = join(input);
    expect(rows[0].energy).not.toBeNull();
    expect(rows[0].box).toBeNull();
    expect(rows[0].boxSource).toBeNull();
    expect(quartilesRecomputed).toBe(false);
  });
});
