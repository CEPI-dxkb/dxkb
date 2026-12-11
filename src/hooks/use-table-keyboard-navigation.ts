"use client";

import { useState } from "react";
import type React from "react";
import { gridKeyAction } from "@/lib/grid/keyboard";

export interface UseTableKeyboardNavigationOptions<T> {
  items: T[];
  /** The keyboard cursor's index in `items`; negative for none. */
  getFocusedIndex: () => number;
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
  /** Called when the cursor moves onto a leading or parent row, and (grid model) for Esc. */
  onClearSelection?: () => void;
  /**
   * Turns on the grid model (plan §8.3): the arrows and Home/End select the
   * row they reach alone (`onSelect`), Shift extends the selection from the
   * anchor to it (this callback), Ctrl/⌘ moves the cursor alone
   * (`setCursorIndex`), Space toggles the cursor row, Esc clears the selection
   * and Ctrl/⌘+A selects every item. A key from a checkbox, button, link or
   * field inside the table is left to it (`gridKeyAction`). Without it,
   * Shift+↑/↓ jump to the first or last row, as Workspace still expects.
   */
  onExtend?: (fromAnchorTo: T) => void;
  /** Grid model: Ctrl/⌘+↑/↓ move the cursor to this index without changing the selection. */
  setCursorIndex?: (index: number) => void;
  /** Grid model: Space on the cursor row. */
  onToggle?: (item: T) => void;
  /** Grid model: Ctrl/⌘+A. */
  onSelectAll?: () => void;
  /**
   * Grid model: Home or End moved the cursor to this index. The table scrolls
   * the cursor into view after the arrows only, so the owner scrolls this row.
   */
  onEdge?: (index: number) => void;
}

export function useTableKeyboardNavigation<T>({
  items,
  getFocusedIndex,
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
    hasSpecialRows && getFocusedIndex() < 0 ? rawFocusedSpecialRow : null;

  const virtualRowCount = leadingOffset + parentOffset + items.length;

  /** The cursor's place among the special rows and the items; -1 for none. */
  const currentVirtualRow = () => {
    const currentItemIndex = getFocusedIndex();
    if (focusedSpecialRow === "leading") return 0;
    if (focusedSpecialRow === "parent") return leadingOffset;
    if (currentItemIndex >= 0) {
      return leadingOffset + parentOffset + currentItemIndex;
    }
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
    const currentItemIndex = getFocusedIndex();
    const focusedItem = currentItemIndex >= 0 ? items[currentItemIndex] : null;
    if (focusedItem) {
      e.preventDefault();
      onEnter(focusedItem);
    }
  };

  /**
   * Moves the cursor onto a special row, which clears the selection unless
   * only the cursor moves. False when `nextVirtual` is an item.
   */
  const focusSpecialRow = (nextVirtual: number, clearsSelection: boolean) => {
    if (!hasSpecialRows || nextVirtual >= leadingOffset + parentOffset) {
      return false;
    }
    setFocusedSpecialRow(nextVirtual < leadingOffset ? "leading" : "parent");
    if (clearsSelection) onClearSelection?.();
    return true;
  };

  const handleGridKey = (e: React.KeyboardEvent) => {
    const action = gridKeyAction(e);
    if (!action) return;
    const currentItemIndex = getFocusedIndex();
    const cursorItem = currentItemIndex >= 0 ? items[currentItemIndex] : null;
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
        if (focusSpecialRow(nextVirtual, mode !== "cursor")) return;
        const nextItemIndex = nextVirtual - leadingOffset - parentOffset;
        const nextItem = items[nextItemIndex];
        if (nextItem == null) return;
        if (hasSpecialRows) setFocusedSpecialRow(null);
        if (mode === "extend") onExtend?.(nextItem);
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

    if (onExtend) {
      handleGridKey(e);
      return;
    }

    if (e.key === "Enter") {
      handleEnter(e);
      return;
    }

    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;

    e.preventDefault();

    const currentVirtual = currentVirtualRow();
    let nextVirtual: number;
    let isJump = false;
    // Without `onExtend`, Shift+↑/↓ jump to an end (Workspace, until it takes
    // the grid model).
    if (e.shiftKey) {
      nextVirtual = e.key === "ArrowDown" ? virtualRowCount - 1 : 0;
      isJump = true;
    } else if (e.key === "ArrowDown") {
      nextVirtual =
        currentVirtual < 0
          ? 0
          : Math.min(currentVirtual + 1, virtualRowCount - 1);
    } else {
      nextVirtual = currentVirtual <= 0 ? 0 : currentVirtual - 1;
    }

    if (focusSpecialRow(nextVirtual, true)) return;

    const nextItemIndex = nextVirtual - leadingOffset - parentOffset;
    const nextItem = items[nextItemIndex];
    if (nextItem != null) {
      if (hasSpecialRows) setFocusedSpecialRow(null);
      onSelect(nextItem, {
        ctrlOrMeta: isJump ? false : e.metaKey || e.ctrlKey,
        shift: false,
      });
    }
  };

  return {
    focusedSpecialRow,
    handleKeyDown,
  };
}
