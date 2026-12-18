import { pathSegments } from "./path-utils";
import type { WorkspaceItem } from "./domain";

const sharerPermissions = new Set(["o", "a"]);

export function shareBlockedReason(
  selection: readonly WorkspaceItem[],
): string | null {
  if (selection.length === 0) return "Select a workspace to share";
  if (selection.length > 1) return "Select one workspace";
  const [item] = selection;
  if (item.type !== "folder" || pathSegments(item.path).length !== 2) {
    return "Only a workspace can be shared";
  }
  if (!sharerPermissions.has(item.permissions?.user ?? "")) {
    return "Only a workspace's owner or an administrator can share it";
  }
  return null;
}
