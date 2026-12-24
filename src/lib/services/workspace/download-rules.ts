import type { WorkspaceItem } from "./domain";
import { forbiddenDownloadTypes } from "./types";

const forbiddenTypes = new Set<string>(forbiddenDownloadTypes);

export function downloadableItems(
  selection: readonly WorkspaceItem[],
): WorkspaceItem[] {
  return selection.filter(
    (item) =>
      Boolean(item.path) && !forbiddenTypes.has(item.type.toLowerCase()),
  );
}

export function downloadBlockedReason(
  selection: readonly WorkspaceItem[],
): string | null {
  if (selection.length === 0) return "Select items to download";
  return downloadableItems(selection).length > 0
    ? null
    : "Select files, folders or job results to download";
}
