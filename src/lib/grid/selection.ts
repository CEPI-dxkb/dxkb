export type PageCheckState = "none" | "some" | "all";

export function pageCheckState(
  pageIds: readonly string[],
  selected: ReadonlySet<string>,
): PageCheckState {
  if (pageIds.length === 0) return "none";
  const count = pageIds.filter((id) => selected.has(id)).length;
  if (count === 0) return "none";
  return count === pageIds.length ? "all" : "some";
}

/** Today's DataTable rule: none or some -> select the whole page; all -> clear the page. */
export function headerCheckboxNext(
  pageIds: readonly string[],
  selected: ReadonlySet<string>,
): Set<string> {
  const next = new Set(selected);
  if (pageCheckState(pageIds, selected) === "all") {
    for (const id of pageIds) next.delete(id);
  } else {
    for (const id of pageIds) next.add(id);
  }
  return next;
}

export function toggleId(
  selected: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** Ids from anchor to target, inclusive, in list order whichever way the range runs. Empty when either id is not in the list. */
export function rangeIds(
  orderedIds: readonly string[],
  anchorId: string,
  targetId: string,
): string[] {
  const from = orderedIds.indexOf(anchorId);
  const to = orderedIds.indexOf(targetId);
  if (from === -1 || to === -1) return [];
  return orderedIds.slice(Math.min(from, to), Math.max(from, to) + 1);
}
