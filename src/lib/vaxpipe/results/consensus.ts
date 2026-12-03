import { rowMedianDelta } from "./box-plot";
import type { BranchMutationRow, ConsensusRow, VaxpipeBranch } from "./types";

/**
 * Cross-branch consensus: how many independent design methods proposed the
 * same substitution at the same position. A plain count over the per-branch
 * frequency rows; nothing is modelled. Sorted by the number of branches, then
 * by the summed count, then in the order the substitutions were first seen.
 * A branch is counted once per substitution, by its first row.
 * `bestMedianDelta` is the lowest `rowMedianDelta`, the same figure the tables show.
 */
export function buildConsensus(
  branches: { branch: VaxpipeBranch; rows: BranchMutationRow[] }[],
): ConsensusRow[] {
  const byKey = new Map<string, ConsensusRow>();
  for (const { branch, rows } of branches) {
    for (const row of rows) {
      const key = `${String(row.position)}:${row.wildType}:${row.mutation}`;
      let entry = byKey.get(key);
      if (entry === undefined) {
        entry = {
          key,
          position: row.position,
          wildType: row.wildType,
          mutation: row.mutation,
          label: row.label,
          branches: [],
          totalCount: 0,
          bestMedianDelta: null,
        };
        byKey.set(key, entry);
      }
      if (entry.branches.some((item) => item.branch === branch)) continue;
      entry.branches.push({
        branch,
        rank: row.rank,
        count: row.count,
        box: row.box,
      });
      entry.totalCount += row.count;
      const median = rowMedianDelta(row);
      if (
        median !== null &&
        (entry.bestMedianDelta === null || median < entry.bestMedianDelta)
      ) {
        entry.bestMedianDelta = median;
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      b.branches.length - a.branches.length || b.totalCount - a.totalCount,
  );
}
