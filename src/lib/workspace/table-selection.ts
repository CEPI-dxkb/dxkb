import type { WorkspaceItem } from "@/lib/services/workspace/domain";

export function selectionPathKey(p: string | undefined): string {
  return (p ?? "").replace(/\/+/g, "/").replace(/^\//, "").replace(/\/$/, "") || "/";
}

export interface SelectionModifiers {
  ctrlOrMeta: boolean;
  shift: boolean;
  /** Where a Shift range starts when there is no anchor (the keyboard cursor). */
  fallbackAnchorPath?: string | null;
}

export interface SelectionResult {
  nextSelection: WorkspaceItem[];
  nextAnchorPath: string | null;
}

export function computeNextSelection(
  orderedItems: WorkspaceItem[],
  currentSelection: WorkspaceItem[],
  anchorPath: string | null,
  clickedItem: WorkspaceItem,
  modifiers: SelectionModifiers,
): SelectionResult {
  const clickedPath = selectionPathKey(clickedItem.path);

  if (!modifiers.ctrlOrMeta && !modifiers.shift) {
    return {
      nextSelection: [clickedItem],
      nextAnchorPath: clickedPath,
    };
  }

  if (modifiers.ctrlOrMeta) {
    const currentPaths = new Set(
      currentSelection.map((s) => selectionPathKey(s.path)),
    );
    const isSelected = currentPaths.has(clickedPath);
    let nextSelection: WorkspaceItem[];
    if (isSelected) {
      nextSelection = currentSelection.filter(
        (s) => selectionPathKey(s.path) !== clickedPath,
      );
    } else {
      nextSelection = [...currentSelection, clickedItem];
    }
    return {
      nextSelection,
      nextAnchorPath: anchorPath ?? clickedPath,
    };
  }

  const indexOfPath = (path: string) =>
    orderedItems.findIndex((i) => selectionPathKey(i.path) === selectionPathKey(path));
  let rangeStartPath = anchorPath;
  let anchorIndex = indexOfPath(anchorPath ?? "");
  if (anchorIndex < 0 && modifiers.fallbackAnchorPath) {
    anchorIndex = indexOfPath(modifiers.fallbackAnchorPath);
    rangeStartPath = modifiers.fallbackAnchorPath;
  }
  const clickedIndex = orderedItems.findIndex(
    (i) => selectionPathKey(i.path) === clickedPath,
  );

  if (anchorIndex < 0 || clickedIndex < 0) {
    return {
      nextSelection: [clickedItem],
      nextAnchorPath: clickedPath,
    };
  }

  const lo = Math.min(anchorIndex, clickedIndex);
  const hi = Math.max(anchorIndex, clickedIndex);
  const nextSelection = orderedItems.slice(lo, hi + 1);

  return {
    nextSelection,
    nextAnchorPath: rangeStartPath,
  };
}
