"use client";

import { useMemo } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type { ListPermissionsResult } from "@/lib/services/workspace/domain";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { buildHomePath } from "@/lib/services/workspace/path-utils";
import { safeDecode } from "@/lib/url";
import type { WorkspaceRepository } from "@/lib/services/workspace/workspace-repository";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";

/** Keep `kind` names stable: they are also the TanStack Query mode tag. */
export type WorkspaceDirectoryMode =
  | { kind: "home"; username: string; path: string }
  | { kind: "sharedRoot"; currentUser: string }
  | { kind: "sharedPath"; fullPath: string }
  | { kind: "publicRoot" }
  | { kind: "publicUser"; username: string }
  | { kind: "publicPath"; fullPath: string }
  | { kind: "jobResult"; fullPath: string; visiblePath: string };

export interface UseWorkspaceDirectoryOptions {
  enabled?: boolean;
  initialItems?: WorkspaceItem[];
  initialPermissions?: ListPermissionsResult;
}

export interface UseWorkspaceDirectoryReturn {
  items: WorkspaceItem[];
  isLoading: boolean;
  isFetching: boolean;
  hasLoaded: boolean;
  /** When the listing last loaded (`dataUpdatedAt`); 0 before it has. */
  dataUpdatedAt: number;
  error: Error | null;
  refetch: () => void;
  memberCountByPath: Record<string, number> | undefined;
  permissions: ListPermissionsResult | undefined;
}

function normalizeFullPath(raw: string): string {
  const decoded = safeDecode(raw);
  return decoded.startsWith("/") ? decoded : `/${decoded}`;
}

/** Merges the user's own top-level workspaces with those shared with them, de-duped by `path`. */
async function fetchSharedRoot(
  repository: WorkspaceRepository,
  currentUser: string,
): Promise<WorkspaceItem[]> {
  const userSegment = currentUser.includes("@")
    ? currentUser
    : `${currentUser}@bvbrc`;
  const [rootListing, userListing] = await Promise.all([
    repository.listDirectory({ path: "/" }),
    repository.listDirectory({ path: `/${userSegment}` }),
  ]);
  const shared = rootListing.filter((item) => {
    const g = item.permissions?.global ?? "";
    const u = item.permissions?.user ?? "";
    if (g !== "n") return false;
    if (u === "o") return false;
    return true;
  });
  const byPath = new Map<string, WorkspaceItem>();
  for (const item of [...userListing, ...shared]) {
    if (!byPath.has(item.path)) byPath.set(item.path, item);
  }
  return Array.from(byPath.values());
}

async function fetchPublicRoot(
  repository: WorkspaceRepository,
): Promise<WorkspaceItem[]> {
  const items = await repository.listDirectory({ path: "/" });
  return items.filter((item) => (item.permissions?.global ?? "") !== "n");
}

async function fetchPublicUser(
  repository: WorkspaceRepository,
  username: string,
): Promise<WorkspaceItem[]> {
  if (!username) return [];
  const userSegment = username.includes("@") ? username : `${username}@bvbrc`;
  const items = await repository.listDirectory({ path: `/${userSegment}` });
  return items.filter((item) => (item.permissions?.global ?? "") !== "n");
}

function modeQueryKey(mode: WorkspaceDirectoryMode): readonly unknown[] {
  switch (mode.kind) {
    case "home":
      return workspaceQueryKeys.browser(mode.username, "home", mode.path);
    case "sharedRoot":
      return workspaceQueryKeys.directory("sharedRoot", {
        user: mode.currentUser,
      });
    case "sharedPath":
      return workspaceQueryKeys.listPath(normalizeFullPath(mode.fullPath));
    case "publicRoot":
      return workspaceQueryKeys.publicRoot();
    case "publicUser":
      return workspaceQueryKeys.publicUser(mode.username);
    case "publicPath":
      return workspaceQueryKeys.publicPath(normalizeFullPath(mode.fullPath));
    case "jobResult":
      return workspaceQueryKeys.jobResult(normalizeFullPath(mode.fullPath));
  }
}

function modeNeedsPermissions(mode: WorkspaceDirectoryMode): boolean {
  return (
    mode.kind === "home" ||
    mode.kind === "sharedRoot" ||
    mode.kind === "sharedPath"
  );
}

function isPublicMode(mode: WorkspaceDirectoryMode): boolean {
  return (
    mode.kind === "publicRoot" ||
    mode.kind === "publicUser" ||
    mode.kind === "publicPath"
  );
}

function modeDirectoryPath(mode: WorkspaceDirectoryMode): string | undefined {
  switch (mode.kind) {
    case "home":
      return buildHomePath(mode.username, mode.path);
    case "sharedPath":
      return normalizeFullPath(mode.fullPath);
    case "publicPath":
      return normalizeFullPath(mode.fullPath);
    case "jobResult":
      return normalizeFullPath(mode.fullPath);
    default:
      return undefined;
  }
}

async function fetchModeItems(
  repository: WorkspaceRepository,
  mode: WorkspaceDirectoryMode,
): Promise<WorkspaceItem[]> {
  switch (mode.kind) {
    case "home":
      return repository.listDirectory({
        path: buildHomePath(mode.username, mode.path),
      });
    case "sharedRoot":
      return fetchSharedRoot(repository, mode.currentUser);
    case "sharedPath":
      return repository.listDirectory({
        path: normalizeFullPath(mode.fullPath),
      });
    case "publicRoot":
      return fetchPublicRoot(repository);
    case "publicUser":
      return fetchPublicUser(repository, mode.username);
    case "publicPath":
      return repository.listDirectory({
        path: normalizeFullPath(mode.fullPath),
      });
    case "jobResult":
      return repository.listDirectory({
        path: normalizeFullPath(mode.fullPath),
      });
  }
}

export function useWorkspaceDirectory(
  mode: WorkspaceDirectoryMode,
  options: UseWorkspaceDirectoryOptions = {},
): UseWorkspaceDirectoryReturn {
  const authenticated = useWorkspaceRepository("authenticated");
  const publicRepo = useWorkspaceRepository("public");
  const repository = isPublicMode(mode) ? publicRepo : authenticated;

  const enabled = options.enabled ?? true;

  const listingQuery: UseQueryResult<WorkspaceItem[]> = useQuery<
    WorkspaceItem[]
  >({
    queryKey: modeQueryKey(mode),
    queryFn: () => fetchModeItems(repository, mode),
    enabled,
    initialData: options.initialItems,
    staleTime: 2 * 60 * 1000,
  });

  const items = listingQuery.data ?? [];
  const itemPaths = items.map((item) => item.path);

  const needsPermissions = modeNeedsPermissions(mode);
  const permissionsEnabled =
    enabled && needsPermissions && itemPaths.length > 0;
  const permissionsQuery = useQuery<ListPermissionsResult>({
    queryKey: workspaceQueryKeys.permissions(itemPaths),
    queryFn: () => repository.listPermissions(itemPaths),
    enabled: permissionsEnabled,
    initialData: needsPermissions ? options.initialPermissions : undefined,
    staleTime: 2 * 60 * 1000,
  });

  const currentPath = modeDirectoryPath(mode);
  const currentPathPermissionsEnabled =
    enabled && !!currentPath && mode.kind === "sharedPath";
  const currentPathPermissionsQuery = useQuery<ListPermissionsResult>({
    queryKey: currentPath
      ? workspaceQueryKeys.permissions([currentPath])
      : workspaceQueryKeys.permissions([]),
    queryFn: () =>
      currentPath
        ? repository.listPermissions([currentPath])
        : Promise.resolve({}),
    enabled: currentPathPermissionsEnabled,
    staleTime: 2 * 60 * 1000,
  });

  // Explicit memo: the compiler leaves this uncached, and a new object each render remounts every workspace table cell.
  const listingData = listingQuery.data;
  const permissionsData = permissionsQuery.data;
  const memberCountByPath = useMemo(() => {
    if (!needsPermissions || !permissionsData) return undefined;
    const counts: Record<string, number> = {};
    for (const item of listingData ?? []) {
      const list = permissionsData[item.path];
      counts[item.path] = Array.isArray(list) ? list.length : 0;
    }
    return counts;
  }, [needsPermissions, permissionsData, listingData]);

  const combinedPermissions: ListPermissionsResult | undefined =
    needsPermissions
      ? {
          ...(currentPathPermissionsQuery.data ?? {}),
          ...(permissionsQuery.data ?? {}),
        }
      : undefined;

  const listingRefetch = listingQuery.refetch;
  const permissionsRefetch = permissionsQuery.refetch;
  const currentPathPermissionsRefetch = currentPathPermissionsQuery.refetch;
  // `refetch()` ignores `enabled`, so each call is gated on its query's condition.
  const refetch = () => {
    if (enabled) void listingRefetch();
    if (permissionsEnabled) void permissionsRefetch();
    if (currentPathPermissionsEnabled) void currentPathPermissionsRefetch();
  };

  return {
    items,
    isLoading: listingQuery.isLoading,
    isFetching: listingQuery.isFetching,
    hasLoaded: listingQuery.data !== undefined,
    dataUpdatedAt: listingQuery.dataUpdatedAt,
    error: listingQuery.error ?? null,
    refetch,
    memberCountByPath,
    permissions: combinedPermissions,
  };
}
