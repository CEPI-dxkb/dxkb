import { pathSegments } from "./path-utils";
import type { ListPermissionsResult, WorkspaceItem } from "./domain";

const sharerPermissions = new Set(["o", "a"]);

export type WorkspaceMemberPermission = "r" | "w" | "a";

export interface ShareMember {
  user: string;
  permission: WorkspaceMemberPermission;
}

export interface ShareDraft {
  members: ShareMember[];
  isPublic: boolean;
}

export interface ShareChanges {
  users: { user: string; permission: "r" | "w" | "n" }[];
  global: "r" | "n" | null;
}

const globalPermissionKey = "global_permission";

function isMemberPermission(
  permission: string,
): permission is WorkspaceMemberPermission {
  return permission === "r" || permission === "w" || permission === "a";
}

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

export function splitPermissionEntries(
  entries: ListPermissionsResult[string],
  ownerId: string,
): ShareDraft {
  const owner = ownerId.toLowerCase();
  const members: ShareMember[] = [];
  let isPublic = false;
  for (const [user, permission] of entries) {
    if (user === globalPermissionKey) {
      isPublic = permission !== "n";
      continue;
    }
    if (!isMemberPermission(permission) || user.toLowerCase() === owner) {
      continue;
    }
    members.push({ user, permission });
  }
  return { members, isPublic };
}

export function diffShare(saved: ShareDraft, draft: ShareDraft): ShareChanges {
  const key = (user: string) => user.toLowerCase();
  const savedBy = new Map(saved.members.map((m) => [key(m.user), m]));
  const draftKeys = new Set(draft.members.map((m) => key(m.user)));
  const users: ShareChanges["users"] = [];
  for (const member of saved.members) {
    if (!draftKeys.has(key(member.user))) {
      users.push({ user: member.user, permission: "n" });
    }
  }
  for (const member of draft.members) {
    const before = savedBy.get(key(member.user));
    if (before?.permission !== member.permission && member.permission !== "a") {
      users.push({
        user: before?.user ?? member.user,
        permission: member.permission,
      });
    }
  }
  let global: ShareChanges["global"] = null;
  if (saved.isPublic !== draft.isPublic) global = draft.isPublic ? "r" : "n";
  return { users, global };
}

export const hasShareChanges = (changes: ShareChanges): boolean =>
  changes.users.length > 0 || changes.global !== null;
