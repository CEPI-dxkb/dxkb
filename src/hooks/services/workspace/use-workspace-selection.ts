"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { isFolderType } from "@/lib/services/workspace/utils";
import {
  computeNextSelection,
  selectionPathKey,
  type SelectionModifiers,
} from "@/lib/workspace/table-selection";

export interface UseWorkspaceSelectionOptions {
  processedItems: WorkspaceItem[];
  /** The unfiltered listing: refreshes a selected item the filters now exclude. Defaults to `processedItems`. */
  listedItems?: WorkspaceItem[];
  panelManuallyHidden: boolean;
  setPanelExpanded: (v: boolean) => void;
}

export interface UseWorkspaceSelectionReturn {
  selectedItems: WorkspaceItem[];
  anchorPath: string | null;
  selectedPaths: string[];
  primaryItem: WorkspaceItem | null;
  handleSelectItem: (
    item: WorkspaceItem,
    modifiers?: SelectionModifiers,
  ) => void;
  clearSelection: () => void;
  /** Selects every listed item (the header checkbox, Ctrl/⌘+A). Stable identity. */
  selectAll: () => void;
}

export function useWorkspaceSelection({
  processedItems,
  listedItems,
  panelManuallyHidden,
  setPanelExpanded,
}: UseWorkspaceSelectionOptions): UseWorkspaceSelectionReturn {
  const [selectedItems, setSelectedItems] = useState<WorkspaceItem[]>([]);
  const [anchorPath, setAnchorPath] = useState<string | null>(null);
  const panelExpansionTimer = useRef<ReturnType<typeof setTimeout>>(null);

  useEffect(() => {
    return () => {
      if (panelExpansionTimer.current)
        clearTimeout(panelExpansionTimer.current);
    };
  }, []);

  useEffect(() => {
    if (panelManuallyHidden && panelExpansionTimer.current) {
      clearTimeout(panelExpansionTimer.current);
      panelExpansionTimer.current = null;
    }
  }, [panelManuallyHidden]);

  const itemByPath = new Map(
    (listedItems ?? processedItems).map((item) => [
      selectionPathKey(item.path),
      item,
    ]),
  );
  const refreshedItems = selectedItems.map(
    (item) => itemByPath.get(selectionPathKey(item.path)) ?? item,
  );
  const currentSelectedItems = refreshedItems.every(
    (item, index) => item === selectedItems[index],
  )
    ? selectedItems
    : refreshedItems;

  const selectedPaths = currentSelectedItems.map((item) =>
    selectionPathKey(item.path),
  );

  const primaryItem: WorkspaceItem | null =
    currentSelectedItems[currentSelectedItems.length - 1] ?? null;

  const selectItem = (
    item: WorkspaceItem,
    modifiers?: SelectionModifiers,
  ) => {
    const { nextSelection, nextAnchorPath } = computeNextSelection(
      processedItems,
      selectedItems,
      anchorPath,
      item,
      modifiers ?? { ctrlOrMeta: false, shift: false },
    );
    setSelectedItems(nextSelection);
    setAnchorPath(nextAnchorPath);
    if (!panelManuallyHidden) {
      if (panelExpansionTimer.current)
        clearTimeout(panelExpansionTimer.current);
      if (isFolderType(item.type)) {
        panelExpansionTimer.current = setTimeout(() => {
          setPanelExpanded(true);
          panelExpansionTimer.current = null;
        }, 500);
      } else {
        panelExpansionTimer.current = null;
        setPanelExpanded(true);
      }
    }
  };

  // Rows memoize on this handler, so its identity must stay stable. The ref is set in a layout effect, never during render.
  const selectItemRef = useRef(selectItem);
  useLayoutEffect(() => {
    selectItemRef.current = selectItem;
  });
  const handleSelectItem = useCallback(
    (item: WorkspaceItem, modifiers?: SelectionModifiers) => {
      selectItemRef.current(item, modifiers);
    },
    [],
  );

  const selectEvery = () => {
    if (processedItems.length === 0) return;
    setSelectedItems(processedItems);
    setAnchorPath((current) => current ?? selectionPathKey(processedItems[0].path));
    if (panelManuallyHidden) return;
    if (panelExpansionTimer.current) clearTimeout(panelExpansionTimer.current);
    panelExpansionTimer.current = null;
    setPanelExpanded(true);
  };

  // The table's header checkbox and its Ctrl/⌘+A key it, like `handleSelectItem`.
  const selectAllRef = useRef(selectEvery);
  useLayoutEffect(() => {
    selectAllRef.current = selectEvery;
  });
  const selectAll = useCallback(() => {
    selectAllRef.current();
  }, []);

  // Explicit memo: row handlers key on it, so it must stay stable without the compiler.
  const clearSelection = useCallback(() => {
    if (panelExpansionTimer.current) {
      clearTimeout(panelExpansionTimer.current);
      panelExpansionTimer.current = null;
    }
    setSelectedItems([]);
    setAnchorPath(null);
  }, []);

  return {
    selectedItems: currentSelectedItems,
    anchorPath,
    selectedPaths,
    primaryItem,
    handleSelectItem,
    clearSelection,
    selectAll,
  };
}
