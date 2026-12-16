import { rowMedianDelta } from "./box-plot";
import type { BranchMutationRow, ConsensusRow, VaxpipeBranch } from "./types";

/**
 * Cross-branch consensus: how many independent design methods proposed the same substitution at the
 * same position, a plain count over the per-branch frequency rows. Sorted by branch count, then
 * summed count, then first-seen order; a branch counts once per substitution (its first row), and
 * `bestMedianDelta` is the lowest `rowMedianDelta`.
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
