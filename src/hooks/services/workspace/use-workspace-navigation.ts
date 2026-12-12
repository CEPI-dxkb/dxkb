"use client";

import { useCallback } from "react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type {
  WorkspaceOpenSource,
  WorkspaceViewMode,
} from "@/types/workspace-browser";
import { isFolderType } from "@/lib/services/workspace/utils";
import { workspaceItemDestination } from "@/lib/services/workspace/path-utils";
import { isViewableType } from "@/components/workspace/file-viewer/file-viewer-registry";

export interface UseWorkspaceNavigationOptions {
  mode: WorkspaceViewMode;
  username: string;
  path: string;
  basePath?: string;
  router: { push: (url: string) => void };
  clearSelection: () => void;
  /**
   * Opens a file a viewer reads in the details panel, at its Preview; `source` says whether Enter
   * opened it (the panel's heading then takes focus).
   */
  onPreview?: (item: WorkspaceItem, source: WorkspaceOpenSource) => void;
}

export function useWorkspaceNavigation({
  mode,
  username,
  path,
  basePath,
  router,
  clearSelection,
  onPreview,
}: UseWorkspaceNavigationOptions) {
  // Explicit memo: the compiler skips this hook (no hook calls) and rows key their handlers on it.
  const navigateToItem = useCallback(
    (item: WorkspaceItem) => {
      router.push(
        workspaceItemDestination({ mode, username, path, basePath }, item),
      );
      clearSelection();
    },
    [mode, username, path, basePath, router, clearSelection],
  );

  // Opens an item (a double-click, or Enter on the cursor row): a folder or a job result
  // navigates, a file a viewer reads opens at its Preview, and anything else does nothing.
  const handleItemDoubleClick = useCallback(
    (item: WorkspaceItem, source: WorkspaceOpenSource = "pointer") => {
      if (isFolderType(item.type)) {
        navigateToItem(item);
        return;
      }
      if (isViewableType(item.type, item.name)) onPreview?.(item, source);
    },
    [navigateToItem, onPreview],
  );

  return {
    navigateToItem,
    handleItemDoubleClick,
  };
}
