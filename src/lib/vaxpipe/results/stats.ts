import type { BoxStats } from "./types";

/**
 * Linear-interpolation quantile of an ascending, non-empty list: numpy's and
 * pandas' default, and what matplotlib's boxplot draws. `plot-energy.cwl`
 * computes `delta_q1`/`delta_q3` with pandas `.quantile()`, so a recomputation
 * here has to agree with the column or one run would draw two different boxes.
 */
function quantile(sortedAscending: readonly number[], p: number): number {
  const position = (sortedAscending.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const low = sortedAscending[lower];
  const high = sortedAscending[upper];
  return low + (high - low) * (position - lower);
}

/**
 * Five-number summary of raw values; values that are not finite numbers are
 * ignored. Throws a `RangeError` for an empty sample instead of inventing a
 * box (callers check `length` first).
 */
export function fiveNumber(values: readonly number[]): BoxStats {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) {
    throw new RangeError("fiveNumber needs at least one finite value");
  }
  return {
    lo: sorted[0],
    q1: quantile(sorted, 0.25),
    med: quantile(sorted, 0.5),
    q3: quantile(sorted, 0.75),
    hi: sorted[sorted.length - 1],
    n: sorted.length,
  };
}
