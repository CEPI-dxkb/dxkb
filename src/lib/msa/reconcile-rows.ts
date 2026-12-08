export interface RowReconciliation {
  /** Distinct drawn row names that have a sequence. */
  matched: number;
  /** Drawn rows (tree leaves) with no sequence in the alignment: the viewer draws them empty. */
  leavesWithoutSequence: string[];
  /** Alignment ids that are not drawn: the viewer drops a sequence its tree has no leaf for. */
  sequencesWithoutLeaf: string[];
}

/**
 * What the viewer did with the alignment's ids and the tree's leaves, from the
 * ids and the row names it reports drawing. A name drawn more than once counts
 * once, so duplicate leaf names cannot inflate `matched`.
 */
export function reconcileRows(
  alignmentIds: readonly string[],
  drawnRowNames: readonly string[],
): RowReconciliation {
  const ids = new Set(alignmentIds);
  const drawn = new Set(drawnRowNames);
  const drawnNames = [...drawn];
  return {
    matched: drawnNames.filter((name) => ids.has(name)).length,
    leavesWithoutSequence: drawnNames.filter((name) => !ids.has(name)),
    sequencesWithoutLeaf: alignmentIds.filter((id) => !drawn.has(id)),
  };
}
