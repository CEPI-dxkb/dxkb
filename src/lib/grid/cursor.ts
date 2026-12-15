import type { GridKeyAction } from "./keyboard";
import { rangeIds, toggleId } from "./selection";

export interface GridCursorState {
  /** The rows on the current page, in order. */
  pageIds: readonly string[];
  /** The keyboard cursor; one not on the page counts as none. */
  cursorId: string | null;
  /** Where a Shift range starts; one not on the page falls back to the cursor. */
  anchorId: string | null;
  selectedIds: readonly string[];
}

export interface GridKeyEffect {
  cursorId: string | null;
  anchorId: string | null;
  /** The whole new selection; absent leaves it as it is. */
  selection?: string[];
  /** Pin the detail panel and focus its heading. */
  open?: boolean;
}

function onPage(pageIds: readonly string[], id: string | null) {
  return id !== null && pageIds.includes(id) ? id : null;
}

/**
 * What a grid key does to the cursor and the selection (plan §8.3). Arrows move
 * the cursor and select its row alone, Shift extends from the anchor,
 * Ctrl/⌘ moves the cursor only; Home/End do the same at the page's ends. Space
 * toggles the cursor row, Enter opens it (selecting it alone, even when it is
 * already part of a larger selection), Esc clears the selection and Ctrl/⌘+A adds the page to it, as the
 * header checkbox does, so picks on other pages stay. Null when the key has
 * nothing to act on, and for "/", which the card's `GridSearchInput` answers.
 */
export function applyGridKey(
  action: GridKeyAction,
  { pageIds, cursorId: rawCursor, anchorId: rawAnchor, selectedIds }: GridCursorState,
): GridKeyEffect | null {
  const cursorId = onPage(pageIds, rawCursor);
  const anchorId = onPage(pageIds, rawAnchor) ?? cursorId;

  const moveTo = (
    target: string,
    mode: "select" | "extend" | "cursor",
  ): GridKeyEffect => {
    if (mode === "cursor") return { cursorId: target, anchorId };
    if (mode === "extend") {
      const from = anchorId ?? target;
      return {
        cursorId: target,
        anchorId: from,
        selection: rangeIds(pageIds, from, target),
      };
    }
    return { cursorId: target, anchorId: target, selection: [target] };
  };

  switch (action.kind) {
    case "move": {
      if (pageIds.length === 0) return null;
      const index = cursorId === null ? -1 : pageIds.indexOf(cursorId);
      const next =
        index === -1
          ? 0
          : Math.min(pageIds.length - 1, Math.max(0, index + action.delta));
      return moveTo(pageIds[next], action.mode);
    }
    case "edge": {
      if (pageIds.length === 0) return null;
      const target = action.to === "first" ? pageIds[0] : pageIds[pageIds.length - 1];
      return moveTo(target, action.extend ? "extend" : "select");
    }
    case "toggle":
      if (cursorId === null) return null;
      return {
        cursorId,
        anchorId: cursorId,
        selection: [...toggleId(new Set(selectedIds), cursorId)],
      };
    case "open":
      return {
        cursorId,
        anchorId,
        open: true,
        // Enter selects the cursor row alone; a selection that is already exactly that row is
        // left as it is.
        ...(cursorId !== null &&
          !(selectedIds.length === 1 && selectedIds[0] === cursorId) && {
            selection: [cursorId],
          }),
      };
    case "clear":
      return { cursorId, anchorId: null, selection: [] };
    case "selectAll":
      return {
        cursorId,
        anchorId,
        selection: [
          ...selectedIds.filter((id) => !pageIds.includes(id)),
          ...pageIds,
        ],
      };
    case "focusSearch":
      return null;
  }
}
