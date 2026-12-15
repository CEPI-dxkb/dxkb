"use client";

import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { FileViewerContent } from "./file-viewer-content";

/**
 * The Workspace details panel's Preview body: the file in the viewer its type reads with (the old
 * `FileViewerPanel` body without its header, whose name, size and actions are now the panel's
 * band, Details section and rail). `WorkspacePanel` loads it through `next/dynamic` when the
 * Preview section first opens, so the viewers stay out of the browser's first load; it fills the
 * frame the panel draws around it. Keyed by path, so a newly selected file starts its viewer anew.
 */
export function WorkspaceFilePreview({ item }: { item: WorkspaceItem }) {
  return <FileViewerContent key={item.path} item={item} />;
}
