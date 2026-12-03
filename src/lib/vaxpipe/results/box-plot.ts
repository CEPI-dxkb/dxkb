import type { BoxStats, BranchMutationRow } from "./types";

/**
 * Pure helpers behind the ΔREU box plot, kept out of the chart module so the
 * dashboard shell (which must not import the lazy chart) can use them too.
 */

/** The share of the y span added above and below the whiskers. */
export const yDomainPadding = 0.08;

/** The span used when every value is zero (or there is no box), so the scale keeps a range. */
const flatSpan = 1;

/**
 * The y domain of a box plot: from the lowest whisker to the highest, always
 * including zero (the wild-type reference line, so an all-positive or an
 * all-negative branch still shows where "no change" is), padded by
 * `yDomainPadding` of that span on both ends.
 */
export function boxPlotYDomain(
  boxes: readonly Pick<BoxStats, "lo" | "hi">[],
): [number, number] {
  const low = Math.min(0, ...boxes.map((box) => box.lo));
  const high = Math.max(0, ...boxes.map((box) => box.hi));
  const span = high === low ? flatSpan : high - low;
  return [low - span * yDomainPadding, high + span * yDomainPadding];
}

/**
 * The median `n` (design models scored) across the rows that have energy
 * data; `null` when none has. Rows can differ in `n`, so the first row is not
 * a stand-in.
 */
export function medianSampleCount(
  rows: readonly Pick<BranchMutationRow, "energy">[],
): number | null {
  const counts = rows
    .flatMap((row) => (row.energy === null ? [] : [row.energy.n]))
    .sort((a, b) => a - b);
  if (counts.length === 0) return null;
  const middle = Math.floor(counts.length / 2);
  return counts.length % 2 === 1
    ? counts[middle]
    : (counts[middle - 1] + counts[middle]) / 2;
}

/**
 * The median ΔREU a row shows: its box's (the tool's own quartiles, or ones
 * recomputed from the samples) and, for a row with an energy row but no box
 * (no Q1 and Q3, and no samples to compute them from), the median the energy
 * summary itself carries. `null` for a row with no energy data at all. The
 * table, the run facts and the consensus all read it, so they agree.
 */
export function rowMedianDelta(
  row: Pick<BranchMutationRow, "box" | "energy">,
): number | null {
  return row.box?.med ?? row.energy?.deltaMedian ?? null;
}

/** The rows that have a box to draw, in order; a row without energy data has none. */
export function boxedRows<Row extends { box: BoxStats | null }>(
  rows: readonly Row[],
): (Row & { box: BoxStats })[] {
  return rows.filter((row): row is Row & { box: BoxStats } => row.box !== null);
}
