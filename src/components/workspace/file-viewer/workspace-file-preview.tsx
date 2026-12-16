"use client";

import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { FileViewerContent } from "./file-viewer-content";

/**
 * The Workspace details panel's Preview body: the file in the viewer its type reads with. `WorkspacePanel`
 * loads it through `next/dynamic` on the first open so the viewers stay out of the first load; keyed by path,
 * so a newly selected file starts its viewer anew.
 */
export function WorkspaceFilePreview({ item }: { item: WorkspaceItem }) {
  return <FileViewerContent key={item.path} item={item} />;
}
