import { aaThreeToOne } from "./residues";
import { fiveNumber } from "./stats";
import type {
  BoxStats,
  BranchMutationRow,
  EnergySampleRow,
  EnergySummaryRow,
  FrequencyRow,
} from "./types";

const mutationToken = /^(\d+)([A-Za-z])_([A-Z]{3})$/;

/** Why the energy row cannot belong to the frequency row, or `null` when it can. */
function summaryMismatch(
  frequency: FrequencyRow,
  summary: EnergySummaryRow,
): string | null {
  const match = mutationToken.exec(summary.mutation.trim());
  if (!match) {
    return `Could not parse the energy row's mutation token "${summary.mutation}".`;
  }
  const position = Number(match[1]);
  if (position !== frequency.position) {
    return (
      `Energy row ${String(summary.mutationIndex)} is at position ${String(position)}, but ` +
      `frequency rank ${String(frequency.rank)} is at position ${String(frequency.position)}.`
    );
  }
  // A code that is not one of the 20 standard residues cannot be compared.
  const residue = aaThreeToOne[match[3]];
  if (residue !== undefined && residue !== frequency.mutation.toUpperCase()) {
    return (
      `Energy row ${String(summary.mutationIndex)} substitutes ${residue}, but ` +
      `frequency rank ${String(frequency.rank)} substitutes ${frequency.mutation}.`
    );
  }
  return null;
}

/** Why these per-model deltas are not the summary row's, or `null` when they are. */
function samplesMismatch(
  summary: EnergySummaryRow,
  samples: readonly EnergySampleRow[],
): string | null {
  const stray = samples.find((sample) => sample.mutation !== summary.mutation);
  if (stray !== undefined) {
    return (
      `Energy samples for row ${String(summary.mutationIndex)} are for ${stray.mutation}, ` +
      `but its summary row is ${summary.mutation}.`
    );
  }
  // Without the tool's own quartiles the box is computed from the samples, so
  // they must be exactly the n models the summary counts, each once. No
  // samples at all is not a mismatch: the row keeps its energy and has no box.
  if (
    samples.length > 0 &&
    (summary.deltaQ1 === null || summary.deltaQ3 === null)
  ) {
    if (samples.length !== summary.n) {
      return (
        `Energy samples for row ${String(summary.mutationIndex)} hold ${String(samples.length)} models, ` +
        `but its summary row counts ${String(summary.n)}.`
      );
    }
    if (new Set(samples.map((sample) => sample.struct)).size !== samples.length) {
      return `Energy samples for row ${String(summary.mutationIndex)} repeat a model number.`;
    }
  }
  return null;
}

function boxOf(
  energy: EnergySummaryRow,
  deltas: number[],
): { box: BoxStats; boxSource: "summary" | "recomputed" } | null {
  // The tool's own quartiles win when the file carries them. A recomputation
  // is not bit-identical: the samples file stores deltas rounded to 3 dp while
  // `plot-energy.cwl` computes on unrounded scores, so with an even n the
  // median can differ by about 0.001 REU.
  if (energy.deltaQ1 !== null && energy.deltaQ3 !== null) {
    return {
      box: {
        lo: energy.deltaMin,
        q1: energy.deltaQ1,
        med: energy.deltaMedian,
        q3: energy.deltaQ3,
        hi: energy.deltaMax,
        n: energy.n,
      },
      boxSource: "summary",
    };
  }
  if (deltas.length > 0) {
    return { box: fiveNumber(deltas), boxSource: "recomputed" };
  }
  return null;
}

/**
 * Join the two halves of one branch's result.
 *
 * `get-mutation-list` takes the top rows of the frequency file in order, so
 * the energy row with `mutation_index` i belongs to frequency rank i. That is
 * an assumption about upstream ordering, so it is checked rather than
 * trusted: the mutation token carries the position and the target residue, and
 * a row that disagrees with the frequency row (or whose samples belong to
 * another mutation) gets a `joinMismatch` and no energy, so a value is never
 * shown against the wrong mutation. `quartilesRecomputed` is true when any row
 * had to be recomputed from the samples.
 */
export function joinBranch(
  freq: FrequencyRow[],
  summary: EnergySummaryRow[],
  samples: EnergySampleRow[],
): { rows: BranchMutationRow[]; quartilesRecomputed: boolean } {
  const summaryByIndex = new Map<number, EnergySummaryRow>();
  for (const row of summary) {
    if (!summaryByIndex.has(row.mutationIndex)) {
      summaryByIndex.set(row.mutationIndex, row);
    }
  }
  const samplesByIndex = new Map<number, EnergySampleRow[]>();
  for (const sample of samples) {
    const list = samplesByIndex.get(sample.mutationIndex);
    if (list) list.push(sample);
    else samplesByIndex.set(sample.mutationIndex, [sample]);
  }

  const rows = freq.map((frequency): BranchMutationRow => {
    const summaryRow = summaryByIndex.get(frequency.rank) ?? null;
    const rowSamples = samplesByIndex.get(frequency.rank) ?? [];
    const joinMismatch =
      summaryRow === null
        ? null
        : (summaryMismatch(frequency, summaryRow) ??
          samplesMismatch(summaryRow, rowSamples));
    const energy = joinMismatch === null ? summaryRow : null;
    const deltas =
      energy === null ? [] : rowSamples.map((sample) => sample.delta);
    const boxed = energy === null ? null : boxOf(energy, deltas);
    return {
      rank: frequency.rank,
      position: frequency.position,
      wildType: frequency.wildType,
      mutation: frequency.mutation,
      label: `${frequency.wildType}${String(frequency.position)}${frequency.mutation}`,
      count: frequency.count,
      energy,
      box: boxed?.box ?? null,
      boxSource: boxed?.boxSource ?? null,
      deltas,
      joinMismatch,
    };
  });

  return {
    rows,
    quartilesRecomputed: rows.some((row) => row.boxSource === "recomputed"),
  };
}
