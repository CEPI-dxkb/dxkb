"use client";

import { useMemo } from "react";
import { sortItems } from "@/lib/services/workspace/sort-items";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type { WorkspaceSortConfig } from "@/types/workspace-browser";
import { lastSegment } from "@/lib/services/workspace/path-utils";

/** A dot-file or an item inside a hidden (dot) folder: shown only with Hidden files on. */
export function isHiddenWorkspaceItem(item: WorkspaceItem): boolean {
  return item.name.startsWith(".") || lastSegment(item.path).startsWith(".");
}

export function useWorkspaceFilteredItems(
  items: WorkspaceItem[],
  options: {
    showHiddenFiles: boolean;
    typeFilter: string;
    searchQuery: string;
    sort: WorkspaceSortConfig;
    /** The signed-in user's owner id: Owner sorts their items as "me", as the column shows them. */
    currentOwnerId?: string;
  },
): WorkspaceItem[] {
  const { showHiddenFiles, typeFilter, searchQuery, sort, currentOwnerId } =
    options;
  const { field: sortField, direction: sortDirection } = sort;

  // Explicit memo: without a hook call the compiler skips this hook, and sortItems returns a new array each render.
  return useMemo(() => {
    let filtered = items;

    if (!showHiddenFiles) {
      filtered = filtered.filter((item) => !isHiddenWorkspaceItem(item));
    }

    if (typeFilter !== "all") {
      filtered = filtered.filter((item) => item.type === typeFilter);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter((item) =>
        item.name.toLowerCase().includes(query),
      );
    }

    return sortItems(
      filtered,
      { field: sortField, direction: sortDirection },
      currentOwnerId,
    );
  }, [
    items,
    showHiddenFiles,
    typeFilter,
    searchQuery,
    sortField,
    sortDirection,
    currentOwnerId,
  ]);
}
