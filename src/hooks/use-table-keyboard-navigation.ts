"use client";

import { useState } from "react";
import type React from "react";
import { gridKeyAction } from "@/lib/grid/keyboard";

export interface UseTableKeyboardNavigationOptions<T> {
  items: T[];
  /** The keyboard cursor's index in `items`; negative while it is on a special row or nowhere. */
  cursorIndex: number;
  /** The arrows and Home/End select the row they reach alone. */
  onSelect: (
    item: T,
    modifiers: { ctrlOrMeta: boolean; shift: boolean },
  ) => void;
  onEnter: (item: T) => void;
  enabled?: boolean;
  leadingOffset?: number;
  parentOffset?: number;
  onLeadingEnter?: () => void;
  onParentEnter?: () => void;
  /** Esc. The cursor reaching a leading or parent row leaves the selection alone. */
  onClearSelection?: () => void;
  /**
   * The grid model (plan §8.3): the arrows and Home/End select the row they
   * reach alone (`onSelect`), Shift extends the selection from the anchor to
   * it (this callback), Ctrl/⌘ moves the cursor alone (`setCursorIndex`),
   * Space toggles the cursor row, Esc clears the selection and Ctrl/⌘+A
   * selects every item. A key from a checkbox, button, link or field inside
   * the table is left to it (`gridKeyAction`).
   */
  onExtend: (fromAnchorTo: T) => void;
  /**
   * Moves the cursor to this index without changing the selection (Ctrl/⌘+↑/↓),
   * and to -1 when it reaches a leading or parent row.
   */
  setCursorIndex?: (index: number) => void;
  /** Space on the cursor row. */
  onToggle?: (item: T) => void;
  /** Ctrl/⌘+A. */
  onSelectAll?: () => void;
  /**
   * Home or End moved the cursor to this index, or to -1 when Home lands on a
   * leading or parent row (scroll to the top). The table scrolls the cursor
   * into view after the arrows only, so the owner scrolls this row.
   */
  onEdge?: (index: number) => void;
}

export function useTableKeyboardNavigation<T>({
  items,
  cursorIndex,
  onSelect,
  onEnter,
  enabled = true,
  leadingOffset = 0,
  parentOffset = 0,
  onLeadingEnter,
  onParentEnter,
  onClearSelection,
  onExtend,
  setCursorIndex,
  onToggle,
  onSelectAll,
  onEdge,
}: UseTableKeyboardNavigationOptions<T>) {
  const [rawFocusedSpecialRow, setFocusedSpecialRow] = useState<
    "leading" | "parent" | null
  >(null);

  const hasSpecialRows = leadingOffset > 0 || parentOffset > 0;

  const focusedSpecialRow =
    hasSpecialRows && cursorIndex < 0 ? rawFocusedSpecialRow : null;

  const firstItemRow = leadingOffset + parentOffset;
  const virtualRowCount = firstItemRow + items.length;

  /** The cursor's place among the special rows and the items; -1 for none. */
  const currentVirtualRow = () => {
    if (focusedSpecialRow === "leading") return 0;
    if (focusedSpecialRow === "parent") return leadingOffset;
    if (cursorIndex >= 0) return firstItemRow + cursorIndex;
    return -1;
  };

  /** Enter: a special row's own action, else the cursor item's. */
  const handleEnter = (e: React.KeyboardEvent) => {
    if (focusedSpecialRow === "leading" && onLeadingEnter) {
      e.preventDefault();
      onLeadingEnter();
      return;
    }
    if (focusedSpecialRow === "parent" && onParentEnter) {
      e.preventDefault();
      onParentEnter();
      return;
    }
    const focusedItem = cursorIndex >= 0 ? items[cursorIndex] : null;
    if (focusedItem) {
      e.preventDefault();
      onEnter(focusedItem);
    }
  };

  /**
   * Moves the cursor onto a special row, off the items. A special row holds
   * the cursor, never the selection, so the selection stays as it is (Esc
   * clears it). False when `nextVirtual` is an item.
   */
  const focusSpecialRow = (nextVirtual: number) => {
    if (!hasSpecialRows || nextVirtual >= firstItemRow) return false;
    setFocusedSpecialRow(nextVirtual < leadingOffset ? "leading" : "parent");
    setCursorIndex?.(-1);
    return true;
  };

  const handleGridKey = (e: React.KeyboardEvent) => {
    const action = gridKeyAction(e);
    if (!action) return;
    const cursorItem = cursorIndex >= 0 ? items[cursorIndex] : null;
    switch (action.kind) {
      case "open":
        handleEnter(e);
        return;
      case "toggle":
        if (!onToggle || cursorItem == null) return;
        e.preventDefault();
        onToggle(cursorItem);
        return;
      case "clear":
        if (!onClearSelection) return;
        e.preventDefault();
        onClearSelection();
        return;
      case "selectAll":
        if (!onSelectAll) return;
        e.preventDefault();
        onSelectAll();
        return;
      case "focusSearch":
        return;
      case "move":
      case "edge": {
        e.preventDefault();
        const currentVirtual = currentVirtualRow();
        let nextVirtual: number;
        let mode: "select" | "extend" | "cursor";
        if (action.kind === "edge") {
          nextVirtual = action.to === "first" ? 0 : virtualRowCount - 1;
          mode = action.extend ? "extend" : "select";
        } else {
          nextVirtual =
            currentVirtual < 0
              ? 0
              : Math.min(
                  virtualRowCount - 1,
                  Math.max(0, currentVirtual + action.delta),
                );
          mode = action.mode;
        }
        // Shift extends over the items only: it stops at the first one
        // rather than step onto a special row. From a special row, every item
        // is below, so Shift+↑ and Shift+Home do nothing there.
        if (mode === "extend" && items.length > 0) {
          if (focusedSpecialRow !== null && nextVirtual <= currentVirtual) {
            return;
          }
          nextVirtual = Math.max(nextVirtual, firstItemRow);
        }
        if (focusSpecialRow(nextVirtual)) {
          if (action.kind === "edge") onEdge?.(-1);
          return;
        }
        const nextItemIndex = nextVirtual - firstItemRow;
        const nextItem = items[nextItemIndex];
        if (nextItem == null) return;
        if (hasSpecialRows) setFocusedSpecialRow(null);
        if (mode === "extend") onExtend(nextItem);
        else if (mode === "cursor" && setCursorIndex) {
          setCursorIndex(nextItemIndex);
        } else onSelect(nextItem, { ctrlOrMeta: false, shift: false });
        if (action.kind === "edge") onEdge?.(nextItemIndex);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!enabled) return;
    if (virtualRowCount === 0) return;
    handleGridKey(e);
  };

  return {
    focusedSpecialRow,
    handleKeyDown,
    /** Puts the cursor on a special row (a click on it); the owner moves its item cursor off. */
    setFocusedSpecialRow,
  };
}
