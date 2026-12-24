/**
 * TanStack Query key factory for workspace queries; `workspaceQueryKeys.all` is
 * the common prefix, so invalidating it refetches everything.
 */

export const workspaceQueryKeys = {
  all: ["workspace"] as const,

  browser: (username: string, base: string, path: string) =>
    [...workspaceQueryKeys.all, "browser", username, base, path] as const,

  directory: (
    mode: string,
    key: Record<string, unknown>,
  ) => [...workspaceQueryKeys.all, "directory", mode, key] as const,

  listPath: (fullPath: string) =>
    [...workspaceQueryKeys.all, "list-path", fullPath] as const,

  sharedRoot: (username: string) =>
    [...workspaceQueryKeys.all, "shared", username] as const,

  userRoot: (username: string) =>
    [...workspaceQueryKeys.all, "user", username] as const,

  publicRoot: () => [...workspaceQueryKeys.all, "public", "root"] as const,
  publicUser: (username: string) =>
    [...workspaceQueryKeys.all, "public", "user", username] as const,
  publicPath: (fullPath: string) =>
    [...workspaceQueryKeys.all, "public", "path", fullPath] as const,

  metadata: (paths: string[]) =>
    [...workspaceQueryKeys.all, "get", paths] as const,

  permissions: (paths: string[]) =>
    [...workspaceQueryKeys.all, "permissions", paths] as const,

  pathResolve: (fullPath: string) =>
    [...workspaceQueryKeys.all, "path-resolve", fullPath] as const,

  jobResult: (dotPath: string) =>
    [...workspaceQueryKeys.all, "job-result", dotPath] as const,

  du: (path: string) => [...workspaceQueryKeys.all, "du", path] as const,

  favorites: (userRoot: string) =>
    [...workspaceQueryKeys.all, "favorites", userRoot] as const,

  miniBrowser: (path: string) =>
    [...workspaceQueryKeys.all, "mini-browser", path] as const,

  search: (
    username: string,
    path: string,
    typesKey: string,
    excludeHidden = false,
  ) =>
    [...workspaceQueryKeys.all, "search", username, path, typesKey, excludeHidden] as const,
};

/**
 * A workspace file's whole text (up to 10 MB), kept out of `workspaceQueryKeys.all` on purpose:
 * every upload, folder, rename and delete (and the Copilot's folder picker, on every page)
 * invalidates that root, which would refetch the file for a listing change. An account change still
 * clears it.
 */
export const workspaceFileTextKey = (path: string) =>
  ["workspace-file-text", path] as const;

/** The CSV viewer's parsed preview of a file (its first 5 MB), keyed by object id so a file re-created at the same path reads again. */
export const workspaceCsvPreviewKey = (path: string, objectId: string) =>
  [...workspaceFileTextKey(path), "csv-preview", objectId] as const;

/**
 * Invalidates everything under the workspace root; pass a more specific key for
 * narrow invalidations.
 */
export function invalidateWorkspace(queryClient: {
  invalidateQueries: (opts: { queryKey: readonly unknown[] }) => unknown;
}): void {
  void queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all });
}
