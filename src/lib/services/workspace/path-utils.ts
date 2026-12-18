/** Domain helpers for workspace path construction and write-access checks. */

import type { ListPermissionsResult, WorkspaceItem } from "./domain";
import type { WorkspaceViewMode } from "@/types/workspace-browser";
import { encodePathSegment, safeDecode } from "@/lib/url";
import { defaultRealm } from "./realm";

/**
 * The place's name, everywhere it is named: crumbs, titles, menus and the messages that mention
 * it. Here, not in a `"use client"` module, so the server pages' metadata gets the value.
 */
export const publicWorkspacesLabel = "Public Workspaces";

export type WorkspaceBreadcrumbViewMode = WorkspaceViewMode | "root";

export interface WorkspaceBreadcrumbDescriptor {
  label: string;
  href?: string;
  icon?: "home" | "public";
  muted?: boolean;
}

export interface WorkspaceNavigationInput {
  mode: WorkspaceViewMode;
  path: string;
  username: string;
  sharedRootUsername?: string;
  /**
   * Overrides `path` when building home-mode child destinations; job-result
   * views pass the dot-prefixed relative path. Ignored in shared/public modes.
   */
  basePath?: string;
}

interface WorkspaceBreadcrumbInput {
  mode: WorkspaceBreadcrumbViewMode;
  path: string;
  username: string;
  currentUsername?: string;
  workspaceRootUsername?: string;
}

export interface WorkspacePathsInput {
  mode: "home" | "shared" | "public";
  username: string;
  path: string;
  myWorkspaceRoot: string;
}

export interface WorkspacePaths {
  currentDirectoryPath: string;
  currentUserWorkspaceRoot: string;
  fullPath: string;
}

export function withWorkspaceRealm(name: string): string {
  return name.includes("@") ? name : `${name}@${defaultRealm}`;
}

export function pathSegments(path: string): string[] {
  return path.split("/").filter(Boolean);
}

export function lastSegment(path: string): string {
  return pathSegments(path).pop() ?? "";
}

export function buildHomePath(username: string, relativePath: string): string {
  const userSegment = withWorkspaceRealm(username);
  const trimmed = relativePath.replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${userSegment}/home/${trimmed}` : `/${userSegment}/home`;
}

export function computeWorkspacePaths({
  mode,
  username,
  path,
  myWorkspaceRoot,
}: WorkspacePathsInput): WorkspacePaths {
  const fullPath = path ? `/${path}` : "";
  const currentUserWorkspaceRoot = myWorkspaceRoot
    ? `/${myWorkspaceRoot}`
    : `/${username}`;
  const currentDirectoryPath =
    mode === "home" ? `${currentUserWorkspaceRoot}/home${fullPath}` : fullPath;
  return { currentDirectoryPath, currentUserWorkspaceRoot, fullPath };
}

export interface CanWriteInput {
  mode: "home" | "shared" | "public";
  fullPath: string;
  currentUser: string;
  fullWorkspaceUsername: string;
  myWorkspaceRoot: string;
  currentDirPermissions: ListPermissionsResult | undefined;
}

/**
 * Whether the current user can write to `fullPath`: false for public, true for
 * owned paths, otherwise per `currentDirPermissions`.
 */
export function canWriteToCurrentDir({
  mode,
  fullPath,
  currentUser,
  fullWorkspaceUsername,
  myWorkspaceRoot,
  currentDirPermissions,
}: CanWriteInput): boolean {
  if (mode === "public") return false;
  if (!fullPath) return false;
  const decodedFullPath = safeDecode(fullPath);
  const isOwnedPath =
    decodedFullPath.startsWith(`/${myWorkspaceRoot}/`) ||
    decodedFullPath.startsWith(`/${currentUser}/`);
  if (isOwnedPath) return true;
  if (!currentDirPermissions) return false;
  const perms = (currentDirPermissions[decodedFullPath] ??
    currentDirPermissions[fullPath]) as [string, string][] | undefined;
  if (!perms) return false;
  const writePerms = new Set(["w", "a", "o"]);
  return perms.some(
    ([user, perm]) =>
      (user === currentUser || user === fullWorkspaceUsername) &&
      writePerms.has(perm),
  );
}

export function hasWorkspaceWritePermission(
  userPermission: string | undefined,
  globalPermission: string | undefined,
): boolean {
  const user = userPermission ?? "";
  const global = globalPermission ?? "";
  return ["o", "a", "w"].some(
    (permission) =>
      user === permission ||
      user.includes(permission) ||
      global === permission ||
      global.includes(permission),
  );
}

/**
 * Matches C0 control characters and DEL; built via the `RegExp` constructor so
 * `no-control-regex` cannot statically analyze it.
 */
const controlCharRegex = new RegExp(
  `[${String.fromCharCode(0)}-${String.fromCharCode(31)}${String.fromCharCode(127)}]`,
  "g",
);

export function sanitizePathSegment(segment: string): string {
  if (typeof segment !== "string") return "";
  return segment.trim().replace(/\0/g, "").replace(controlCharRegex, "");
}

/**
 * Encodes a path segment for workspace URLs, keeping RFC 3986-legal characters
 * (`@`, `,`, `&`) readable; control characters are removed.
 */
export function encodeWorkspaceSegment(segment: string): string {
  return encodePathSegment(sanitizePathSegment(segment));
}

export function parsePathSegments(path: string): string[] {
  return path
    .replace(/^\//, "")
    .split("/")
    .map(sanitizePathSegment)
    .filter(Boolean);
}

export function buildEncodedSegmentPath(segments: string[]): string {
  return segments.map(encodeWorkspaceSegment).join("/");
}

function workspaceNavigationBases(username: string) {
  const safeUsername = sanitizePathSegment(username);
  const encodedUsername = encodeWorkspaceSegment(safeUsername);
  return {
    home: safeUsername
      ? `/workspace/${encodedUsername}/home`
      : "/workspace/home",
    shared: safeUsername
      ? `/workspace/${encodedUsername}`
      : "/workspace/shared",
  };
}

export function workspaceItemDestination(
  input: WorkspaceNavigationInput,
  item: Pick<WorkspaceItem, "name" | "path">,
): string {
  const bases = workspaceNavigationBases(input.username);
  if (input.mode === "public") {
    return `/workspace/public/${buildEncodedSegmentPath(parsePathSegments(item.path))}`;
  }
  if (input.mode === "shared") {
    return `/workspace/${buildEncodedSegmentPath(parsePathSegments(item.path))}`;
  }
  const segments = parsePathSegments(input.basePath ?? input.path);
  segments.push(sanitizePathSegment(item.name));
  return `${bases.home}/${buildEncodedSegmentPath(segments)}`;
}

export function workspaceParentDestination(
  input: WorkspaceNavigationInput,
): string {
  const bases = workspaceNavigationBases(input.username);
  const segments = parsePathSegments(input.path);
  if (input.mode === "public") {
    return segments.length <= 1
      ? "/workspace/public"
      : `/workspace/public/${buildEncodedSegmentPath(segments.slice(0, -1))}`;
  }
  if (input.mode === "shared") {
    if (segments.length <= 1) {
      return input.sharedRootUsername != null
        ? `/workspace/${encodeWorkspaceSegment(
            sanitizePathSegment(input.sharedRootUsername),
          )}`
        : bases.shared;
    }
    return `/workspace/${buildEncodedSegmentPath(segments.slice(0, -1))}`;
  }
  const parentPath = buildEncodedSegmentPath(segments.slice(0, -1));
  return `${bases.home}${parentPath ? `/${parentPath}` : ""}`;
}

export function workspaceRootDestination(username: string): string {
  return workspaceNavigationBases(username).shared;
}

function formatBreadcrumbLabel(
  segment: string,
  currentUsername?: string,
): string {
  const safe = sanitizePathSegment(safeDecode(segment));
  if (!currentUsername || safe === currentUsername) return safe;
  return safe.startsWith(`${currentUsername}@`) ? currentUsername : safe;
}

/**
 * Maps path segments to breadcrumb descriptors; only the href differs per mode,
 * so each caller supplies its own builder.
 */
function segmentCrumbs(
  segments: string[],
  currentUsername: string | undefined,
  hrefFor: (index: number) => string,
  accountFirst: boolean,
): WorkspaceBreadcrumbDescriptor[] {
  return segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    return {
      // Only an account segment shortens to the user name; a folder keeps its own name.
      label: formatBreadcrumbLabel(
        segment,
        accountFirst && index === 0 ? currentUsername : undefined,
      ),
      href: isLast ? undefined : hrefFor(index),
      muted: !isLast,
    };
  });
}

export function buildWorkspaceBreadcrumbs({
  mode,
  path,
  username,
  currentUsername,
  workspaceRootUsername,
}: WorkspaceBreadcrumbInput): WorkspaceBreadcrumbDescriptor[] {
  const segments = parsePathSegments(path);
  const safeUsername = sanitizePathSegment(username);
  const encodedUsername = encodeWorkspaceSegment(safeUsername);
  const usernameRootHref = username
    ? `/workspace/${encodedUsername}`
    : "/workspace";

  if (mode === "root") {
    return [
      {
        label: formatBreadcrumbLabel(safeUsername, currentUsername),
        href: usernameRootHref,
      },
    ];
  }

  if (mode === "public") {
    return [
      {
        label: publicWorkspacesLabel,
        href: segments.length === 0 ? undefined : "/workspace/public",
        icon: "public",
        muted: segments.length > 0,
      },
      ...segmentCrumbs(
        segments,
        currentUsername,
        (index) =>
          `/workspace/public/${buildEncodedSegmentPath(
            segments.slice(0, index + 1),
          )}`,
        true,
      ),
    ];
  }

  if (mode === "shared") {
    const myRoot = workspaceRootUsername || currentUsername;
    return segmentCrumbs(segments, currentUsername, (index) =>
      // The first shared segment is another user's root; link it to our root so
      // the crumb walks back into the current user's workspace.
      index === 0 && myRoot
        ? `/workspace/${encodeWorkspaceSegment(myRoot)}`
        : `/workspace/${buildEncodedSegmentPath(segments.slice(0, index + 1))}`,
      true,
    );
  }

  const homeBase = username
    ? `/workspace/${encodedUsername}/home`
    : "/workspace/home";
  return [
    {
      label: formatBreadcrumbLabel(safeUsername, currentUsername),
      href: usernameRootHref,
      icon: "home",
      muted: segments.length > 0,
    },
    {
      label: "home",
      href: segments.length === 0 ? undefined : homeBase,
      muted: segments.length > 0,
    },
    ...segmentCrumbs(
      segments,
      currentUsername,
      (index) =>
        `${homeBase}/${buildEncodedSegmentPath(segments.slice(0, index + 1))}`,
      false,
    ),
  ];
}

/**
 * Full username with @realm for workspace URLs and paths. The realm differs per
 * account (`@patricbrc.org` legacy, `@bvbrc` newer), so never build a path from
 * the short form plus an assumed realm; the canonical profile `id` wins over
 * the login name, since the workspace is owned under `id@realm`.
 */
export function workspaceUsername(
  user: { id?: string; username?: string; realm?: string } | null,
): string {
  if (!user) return "";
  const name = user.id || user.username;
  if (!name) return "";
  if (!user.realm || name.includes("@")) return name;
  return `${name}@${user.realm}`;
}
