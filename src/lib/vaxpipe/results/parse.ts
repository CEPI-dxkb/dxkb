import {
  optionalNumber,
  readTableRows,
  requireCount,
  requireInteger,
  requireNumber,
  requireNumberOrBlank,
  requirePositiveInteger,
  requireText,
  type TableRow,
} from "./csv";
import {
  ResultsParseError,
  type EnergySampleRow,
  type EnergySummaryRow,
  type FrequencyRow,
} from "./types";

const frequencyColumns = ["Position", "WildType", "Mutation", "Count"];

// `plot-energy.cwl`'s summary schema. `delta_q1`/`delta_q3` are deliberately
// not required: they were added on 2026-09-02, so a run from before then has a
// valid summary without them and its quartiles are recomputed from the
// samples. `branch` and `sample` are not needed either: the file name says
// which branch it belongs to.
const energySummaryColumns = [
  "mutation_index",
  "mutation",
  "n",
  "delta_min",
  "delta_median",
  "delta_max",
  "delta_mean",
  "delta_sd",
  "lowest_design",
  "lowest_control",
  "lowest_delta",
];

// Read when present, so a file that names one twice is as ambiguous as one
// that names a required column twice.
const energySummaryOptionalColumns = ["delta_q1", "delta_q3"];

const energySampleColumns = ["mutation_index", "mutation", "struct", "delta"];

/**
 * `{sample}_{branch}_frequency.csv`. `rank` is the 1-based file order: GoWe
 * already sorts by Count descending (ties first-seen), so rows are never
 * re-sorted. Throws a `ResultsParseError` for a file with no rows.
 */
export function parseFrequencyCsv(text: string, file: string): FrequencyRow[] {
  return readTableRows(text, file, frequencyColumns).map((row, index) => ({
    rank: index + 1,
    position: requirePositiveInteger(row, "Position", file),
    wildType: requireText(row, "WildType", file),
    mutation: requireText(row, "Mutation", file),
    count: requireCount(row, "Count", file),
  }));
}

/**
 * `{sample}_{branch}_energy_delta_by_mutation.csv`, columns read by name.
 * Throws a `ResultsParseError` for a `mutation_index` that repeats: which row
 * holds that mutation's energy would be ambiguous.
 */
export function parseEnergySummaryCsv(
  text: string,
  file: string,
): EnergySummaryRow[] {
  const lineOfIndex = new Map<number, number>();
  return readTableRows(
    text,
    file,
    energySummaryColumns,
    energySummaryOptionalColumns,
  ).map((row) => {
    const mutationIndex = requirePositiveInteger(row, "mutation_index", file);
    const firstLine = lineOfIndex.get(mutationIndex);
    if (firstLine !== undefined) {
      throw new ResultsParseError(
        file,
        `${file} line ${String(row.line)}: mutation_index ${String(mutationIndex)} ` +
          `repeats line ${String(firstLine)}.`,
      );
    }
    lineOfIndex.set(mutationIndex, row.line);
    return readSummaryRow(row, mutationIndex, file);
  });
}

function readSummaryRow(
  row: TableRow,
  mutationIndex: number,
  file: string,
): EnergySummaryRow {
  return {
    mutationIndex,
    mutation: requireText(row, "mutation", file),
    n: requireCount(row, "n", file),
    deltaMin: requireNumber(row, "delta_min", file),
    deltaQ1: optionalNumber(row, "delta_q1"),
    deltaMedian: requireNumber(row, "delta_median", file),
    deltaQ3: optionalNumber(row, "delta_q3"),
    deltaMax: requireNumber(row, "delta_max", file),
    deltaMean: requireNumber(row, "delta_mean", file),
    deltaSd: requireNumberOrBlank(row, "delta_sd", file),
    lowestDesign: requireNumber(row, "lowest_design", file),
    lowestControl: requireNumber(row, "lowest_control", file),
    lowestDelta: requireNumber(row, "lowest_delta", file),
  };
}

/** `{sample}_{branch}_energy_delta_samples.csv`: one ΔREU per design model. */
export function parseEnergySamplesCsv(
  text: string,
  file: string,
): EnergySampleRow[] {
  return readTableRows(text, file, energySampleColumns).map((row) => ({
    mutationIndex: requirePositiveInteger(row, "mutation_index", file),
    mutation: requireText(row, "mutation", file),
    struct: requireInteger(row, "struct", file),
    delta: requireNumber(row, "delta", file),
  }));
}
