import type { BranchResult } from "@/lib/vaxpipe/results/branch";
import type {
  BranchMutationRow,
  VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";

/**
 * The mutation the viewer picked: a branch's row, named by its rank in that
 * branch (a branch's ranks are unique, a position is not). `ResultsSection`
 * holds it and passes it down; clearing it when the active branch tab changes
 * belongs to whoever draws the tabs.
 */
export interface ResultsSelection {
  branch: VaxpipeBranch;
  rank: number;
}

export interface SelectedMutation {
  branch: VaxpipeBranch;
  row: BranchMutationRow;
}

/** The selected row, or `null` for no selection or a row the branch does not have (yet). */
export function selectedMutationOf(
  branches: readonly Pick<BranchResult, "branch" | "rows">[],
  selection: ResultsSelection | null,
): SelectedMutation | null {
  if (selection === null) return null;
  const row = branches
    .find((item) => item.branch === selection.branch)
    ?.rows.find((candidate) => candidate.rank === selection.rank);
  return row === undefined ? null : { branch: selection.branch, row };
}
