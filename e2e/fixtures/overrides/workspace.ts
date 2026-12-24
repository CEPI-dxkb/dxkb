import {
  buildBrowserRpcSuccess,
} from "@/lib/e2e-fixtures/envelopes";
import { workshopWorkspacePath } from "@/lib/services/workspace/workshop";
import type { JsonOverride, JsonOverrideBody } from "../../mocks/backends";

export const e2eUsername = "e2e-test-user@patricbrc.org";
export const e2eHomePath = `/${e2eUsername}/home`;

const mockWorkspaceItems = [
  {
    name: "home",
    path: e2eHomePath,
    type: "folder",
    size: 0,
    created: "2026-01-01T00:00:00Z",
    updated: "2026-04-01T00:00:00Z",
  },
  {
    name: "sample.fastq",
    path: `${e2eHomePath}/sample.fastq`,
    type: "reads",
    size: 1048576,
    created: "2026-03-01T00:00:00Z",
    updated: "2026-03-01T00:00:00Z",
  },
  {
    name: "favorites.json",
    path: `${e2eHomePath}/favorites.json`,
    type: "json",
    size: 2,
    created: "2026-01-01T00:00:00Z",
    updated: "2026-01-01T00:00:00Z",
  },
];

/**
 * Tuple shape parsed by `parseTupleToRawObject` in
 * src/lib/services/workspace/adapters/parsers.ts.
 */
export interface TupleItem {
  name: string;
  type: string;
  parentPath: string;
  creationTime?: string;
  id?: string;
  ownerId?: string;
  size?: number;
  userMeta?: Record<string, unknown>;
  autoMeta?: Record<string, unknown>;
  userPermission?: string;
  globalPermission?: string;
  linkReference?: string;
}

function workspaceTuple(item: TupleItem): unknown[] {
  const parentWithSlash = item.parentPath.endsWith("/") ? item.parentPath : `${item.parentPath}/`;
  return [
    item.name,
    item.type,
    parentWithSlash,
    item.creationTime ?? "2026-04-01T00:00:00Z",
    item.id ?? `id-${item.name}`,
    item.ownerId ?? e2eUsername,
    item.size ?? 0,
    item.userMeta ?? {},
    item.autoMeta ?? {},
    item.userPermission ?? "o",
    item.globalPermission ?? "n",
    item.linkReference ?? "",
  ];
}

interface MockLsOptions {
  pathItems: Record<string, TupleItem[]>;
}

function mockWorkspaceLsResult(options: MockLsOptions): unknown {
  const map: Record<string, unknown[][]> = {};
  for (const [path, items] of Object.entries(options.pathItems)) {
    map[path] = items.map(workspaceTuple);
  }
  return [map];
}

/** A `Workspace.list_permissions` row: a user and `r`, `w` or `a`, or the public flag as `["global_permission", "r" | "n"]`. */
export type PermissionTuple = [string, string];

export interface SetPermissionsParams {
  path: string;
  permissions: PermissionTuple[];
  new_global_permission?: string;
}

const globalPermissionKey = "global_permission";

export interface WorkspacePermissionsMock {
  readonly setCalls: SetPermissionsParams[];
  tuplesFor(path: string): PermissionTuple[];
  /** List it in `extraRpc`. */
  readonly setOverride: JsonOverride;
}

interface WorkspacePermissionsMockOptions {
  /** Tuples by workspace path; any other path is private. */
  initial?: Record<string, PermissionTuple[]>;
  /** Makes every `set_permissions` fail with this Workspace message (HTTP 500), changing nothing. */
  setFailure?: string;
}

/**
 * Permissions as the real Workspace keeps them: the owner is never a row, the
 * public flag is the last tuple, and an `n` entry removes its user.
 */
export function mockWorkspacePermissions(
  options: WorkspacePermissionsMockOptions = {},
): WorkspacePermissionsMock {
  const state = new Map<string, PermissionTuple[]>(
    Object.entries(options.initial ?? {}),
  );
  const setCalls: SetPermissionsParams[] = [];
  const tuplesFor = (path: string): PermissionTuple[] =>
    state.get(path) ?? [[globalPermissionKey, "n"]];

  const applyCall = (call: SetPermissionsParams): PermissionTuple[] => {
    const current = tuplesFor(call.path);
    const users = new Map(
      current.filter(([user]) => user !== globalPermissionKey),
    );
    const global =
      call.new_global_permission ??
      current.find(([user]) => user === globalPermissionKey)?.[1] ??
      "n";
    for (const [user, permission] of call.permissions) {
      if (permission === "n") users.delete(user);
      else users.set(user, permission);
    }
    const next: PermissionTuple[] = [
      ...users,
      [globalPermissionKey, global],
    ];
    state.set(call.path, next);
    return next;
  };

  const failure = options.setFailure;
  const setOverride: JsonOverride = {
    ...workspaceRpcOverride("Workspace.set_permissions", ({ parsedBody }) => {
      const call = (parsedBody as { params: [SetPermissionsParams] }).params[0];
      setCalls.push(call);
      if (failure !== undefined) {
        return {
          error: "BV-BRC API error: 500 Internal Server Error",
          apiResponse: { code: -32603, message: `_ERROR_${failure}_ERROR_` },
        };
      }
      return buildBrowserRpcSuccess([applyCall(call)]);
    }),
    ...(failure === undefined ? {} : { status: 500 }),
  };

  return { setCalls, tuplesFor, setOverride };
}

function mockWorkspaceGetContent(content: string): unknown {
  return [[[{ name: "favorites.json", type: "json" }, content]]];
}

export function workspaceRpcOverride(
  rpcMethod: string,
  body: JsonOverrideBody,
): JsonOverride {
  return {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => (parsed as { method?: string } | null)?.method === rpcMethod,
    body,
  };
}

/**
 * A favorites.json that keeps what is written to it, so a toggle shows on the next read.
 * List before `buildWorkspaceOverrides(...)`.
 */
export function mockWorkspaceFavorites(): JsonOverride[] {
  let folders: string[] = [];
  interface FavoritesRpc {
    method?: string;
    params?: [{ objects?: (string | string[])[] }];
  }
  const override = (
    method: string,
    body: (rpc: FavoritesRpc) => unknown,
  ): JsonOverride => ({
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const rpc = parsed as FavoritesRpc | null;
      const first = rpc?.params?.[0].objects?.[0];
      return (
        rpc?.method === method &&
        (Array.isArray(first) ? first[0] : first) === favoritesPath
      );
    },
    body: ({ parsedBody }) => body(parsedBody as FavoritesRpc),
  });

  return [
    override("Workspace.get", () =>
      buildBrowserRpcSuccess(
        mockWorkspaceGetContent(JSON.stringify({ folders })),
      ),
    ),
    override("Workspace.create", (rpc) => {
      const content = rpc.params?.[0].objects?.[0]?.[3] ?? "{}";
      folders = (JSON.parse(content) as { folders: string[] }).folders;
      return buildBrowserRpcSuccess([[]]);
    }),
  ];
}

/**
 * List before `buildWorkspaceOverrides(...)`: its `Workspace.get` entries
 * answer every path and the first match wins.
 */
export function workspaceObjectContentOverride(
  item: TupleItem,
  content: string,
): JsonOverride {
  const path = `${item.parentPath.replace(/\/+$/, "")}/${item.name}`;
  return {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const body = parsed as {
        method?: string;
        params?: [{ objects?: string[]; metadata_only?: boolean }];
      } | null;
      return (
        body?.method === "Workspace.get" &&
        body.params?.[0].metadata_only === false &&
        body.params[0].objects?.length === 1 &&
        body.params[0].objects[0] === path
      );
    },
    body: buildBrowserRpcSuccess([[[workspaceTuple(item), content]]]),
  };
}

interface BuildWorkspaceOverridesOptions {
  pathItems?: Record<string, TupleItem[]>;
  favorites?: string[];
  searchItems?: TupleItem[];
  extraRpc?: JsonOverride[];
  /**
   * Appends file `Workspace.create` tuples to `pathItems` so the next ls
   * shows the upload.
   */
  reflectUploads?: boolean;
  /**
   * Appends folder `Workspace.create` tuples to `pathItems`; independent of
   * `reflectUploads`.
   */
  reflectFolderCreates?: boolean;
  /**
   * Answers unmatched `Workspace.*` RPCs with `{ result: [[]] }`; off by
   * default so unknown traffic fails strict mode.
   */
  permissiveCatchall?: boolean;
  /**
   * What `Workspace.list_permissions` answers; list its `setOverride` in
   * `extraRpc`. Without it every path is private.
   */
  permissions?: WorkspacePermissionsMock;
}

const defaultHomeItems: TupleItem[] = [
  {
    name: "Datasets",
    type: "folder",
    parentPath: e2eHomePath,
    creationTime: "2026-02-01T00:00:00Z",
    size: 0,
  },
  {
    name: "Analysis",
    type: "folder",
    parentPath: e2eHomePath,
    creationTime: "2026-02-15T00:00:00Z",
    size: 0,
  },
  {
    name: "sample.fastq",
    type: "reads",
    parentPath: e2eHomePath,
    creationTime: "2026-03-01T00:00:00Z",
    size: 1048576,
  },
  {
    name: "notes.json",
    type: "json",
    parentPath: e2eHomePath,
    creationTime: "2026-03-10T00:00:00Z",
    size: 64,
  },
  {
    name: "logo.png",
    type: "png",
    parentPath: e2eHomePath,
    creationTime: "2026-03-12T00:00:00Z",
    size: 2048,
  },
];

const favoritesPath = `/${e2eUsername}/home/.preferences/favorites.json`;

function findKnownItem(
  pathItems: Partial<Record<string, TupleItem[]>>,
  fullPath: string,
): TupleItem | null {
  for (const [parent, items] of Object.entries(pathItems)) {
    if (!items) continue;
    const parentNoTrailing = parent.replace(/\/+$/, "");
    for (const item of items) {
      if (`${parentNoTrailing}/${item.name}` === fullPath) return item;
    }
  }
  if (pathItems[fullPath]) {
    const lastSlash = fullPath.lastIndexOf("/");
    const name = lastSlash >= 0 ? fullPath.slice(lastSlash + 1) : fullPath;
    const parentPath = lastSlash > 0 ? fullPath.slice(0, lastSlash) : "/";
    return { name, type: "folder", parentPath };
  }
  return null;
}

export function buildWorkspaceOverrides(
  options: BuildWorkspaceOverridesOptions = {},
): JsonOverride[] {
  const pathItems = { ...(options.pathItems ?? { [e2eHomePath]: defaultHomeItems }) };
  const favorites = options.favorites ?? [];
  const searchItems = options.searchItems ?? defaultHomeItems;

  const lsOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const body = parsed as { method?: string; params?: unknown[] } | null;
      if (body?.method !== "Workspace.ls") return false;
      const params = body.params?.[0] as { paths?: string[]; recursive?: boolean } | undefined;
      return params?.recursive !== true;
    },
    // The function body lets the reflect flags mutate `pathItems` between
    // calls.
    body: () => buildBrowserRpcSuccess(mockWorkspaceLsResult({ pathItems })),
  };

  const searchOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const body = parsed as { method?: string; params?: unknown[] } | null;
      if (body?.method !== "Workspace.ls") return false;
      const params = body.params?.[0] as { paths?: string[]; recursive?: boolean } | undefined;
      return params?.recursive === true;
    },
    body: ({ parsedBody }) => {
      // Keyed by requested path so parseLsResult's exact lookup always hits,
      // whatever the realm or trailing slash.
      const params = (parsedBody as { params?: unknown[] } | null)?.params?.[0] as
        | { paths?: string[] }
        | undefined;
      const requestedPath = params?.paths?.[0] ?? `/${e2eUsername}/home/`;
      return buildBrowserRpcSuccess([
        {
          [requestedPath]: searchItems.map(workspaceTuple),
        },
      ]);
    },
  };

  const permissions = options.permissions ?? mockWorkspacePermissions();
  const listPermsOverride = workspaceRpcOverride(
    "Workspace.list_permissions",
    ({ parsedBody }) => {
      const requested =
        (parsedBody as { params?: [{ objects?: string[] }] } | null)?.params?.[0]
          .objects ?? [];
      return buildBrowserRpcSuccess([
        Object.fromEntries(
          requested.map((path) => [path, permissions.tuplesFor(path)]),
        ),
      ]);
    },
  );

  const getOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const body = parsed as { method?: string; params?: unknown[] } | null;
      if (body?.method !== "Workspace.get") return false;
      const params = body.params?.[0] as { objects?: string[] } | undefined;
      return params?.objects?.includes(favoritesPath) ?? false;
    },
    body: buildBrowserRpcSuccess(
      mockWorkspaceGetContent(JSON.stringify({ folders: favorites })),
    ),
  };

  const createOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) =>
      (parsed as { method?: string } | null)?.method === "Workspace.create",
    body: ({ parsedBody }) => {
      const params = (parsedBody as { params?: unknown[] } | null)?.params?.[0] as
        | { objects?: unknown[][] }
        | undefined;
      const firstObject = params?.objects?.[0];
      const fullPath = Array.isArray(firstObject) ? String(firstObject[0] as string | number | undefined ?? "") : "";
      const type = Array.isArray(firstObject) ? ((firstObject[1] as string | undefined) ?? "unspecified") : "unspecified";
      const lastSlash = fullPath.lastIndexOf("/");
      const name = lastSlash >= 0 ? fullPath.slice(lastSlash + 1) : fullPath || "uploaded";
      const parentPath = lastSlash > 0 ? fullPath.slice(0, lastSlash) : e2eHomePath;
      const isDirectory = type === "Directory";
      const shouldReflect = isDirectory
        ? options.reflectFolderCreates === true
        : options.reflectUploads === true;
      if (shouldReflect) {
        const existing = pathItems[parentPath] ?? [];
        if (!existing.some((it) => it.name === name)) {
          pathItems[parentPath] = [
            ...existing,
            { name, type, parentPath, creationTime: "2026-04-20T00:00:00Z", size: 0 },
          ];
        }
      }
      return buildBrowserRpcSuccess([
        [
          [
            name,
            type,
            `${parentPath}/`,
            "2026-04-20T00:00:00Z",
            `id-${name}`,
            e2eUsername,
            0,
            {},
            {},
            "o",
            "n",
            "http://127.0.0.1/shock/upload/stub",
          ],
        ],
      ]);
    },
  };

  const updateMetaOverride = workspaceRpcOverride(
    "Workspace.update_auto_meta",
    buildBrowserRpcSuccess([[]]),
  );

  const duOverride: JsonOverride = {
    ...workspaceRpcOverride("Workspace.du", ""),
    body: ({ parsedBody }) => {
      const params = (parsedBody as { params?: { paths?: string[] }[] } | null)
        ?.params?.[0];
      const paths = params?.paths ?? [];
      return buildBrowserRpcSuccess([paths.map((path) => [path, 0, 0, 0, ""])]);
    },
  };

  // Known paths resolve against `pathItems` (path resolution needs them);
  // unknown ones get a 500 so the output-name availability check treats them
  // as free.
  const getKnownOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) => {
      const body = parsed as { method?: string; params?: unknown[] } | null;
      if (body?.method !== "Workspace.get") return false;
      const objects = (body.params?.[0] as { objects?: string[] } | undefined)?.objects ?? [];
      return objects.some((p) => findKnownItem(pathItems, p) !== null);
    },
    body: ({ parsedBody }) => {
      const objects =
        ((parsedBody as { params?: unknown[] } | null)?.params?.[0] as
          | { objects?: string[] }
          | undefined)?.objects ?? [];
      const perPath = objects.map((p) => {
        const item = findKnownItem(pathItems, p);
        return item ? [workspaceTuple(item)] : [];
      });
      return buildBrowserRpcSuccess([perPath]);
    },
  };

  const getNotFoundOverride: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) =>
      (parsed as { method?: string } | null)?.method === "Workspace.get",
    status: 500,
    // The proxy answers a missing object with an HTTP 500 carrying its
    // message in `apiResponse` (see `sanitizeUpstreamError`), which
    // `workspace-errors.ts` reads.
    body: {
      error: "BV-BRC API error: 500 Internal Server Error",
      apiResponse: { code: -32603, message: "_ERROR_Object not found!_" },
    },
  };

  const workspaceCatchall: JsonOverride = {
    url: /\/api\/services\/workspace(?:$|\?)/,
    method: "POST",
    body: buildBrowserRpcSuccess([[]]),
  };

  return [
    lsOverride,
    searchOverride,
    listPermsOverride,
    getOverride,
    createOverride,
    updateMetaOverride,
    duOverride,
    ...(options.extraRpc ?? []),
    getKnownOverride,
    getNotFoundOverride,
    ...(options.permissiveCatchall ? [workspaceCatchall] : []),
    {
      url: /\/api\/workspace\/view\//,
      method: "GET",
      body: '{"hello":"world"}',
      headers: { "Content-Type": "text/plain" },
    },
    {
      url: /\/api\/workspace\/preview\//,
      method: "GET",
      body: { preview: "{}", contentType: "application/json" },
    },
    {
      url: /\/api\/services\/workspace\/upload/,
      method: "POST",
      body: { success: true, id: "upload-1" },
    },
  ];
}

/**
 * The file view and preview routes only. Workspace RPCs (`Workspace.ls` and
 * the rest) are not answered here: a spec that lists a folder uses
 * `buildWorkspaceOverrides`.
 */
export const workspaceOverrides: JsonOverride[] = [
  {
    url: /\/api\/workspace\/view/,
    method: "GET",
    body: { items: mockWorkspaceItems },
  },
  {
    url: /\/api\/workspace\/preview/,
    method: "GET",
    body: { preview: "{}", contentType: "application/json" },
  },
];

export const workspacePopulatedOverrides = buildWorkspaceOverrides();

export const workspaceEmptyOverrides = buildWorkspaceOverrides({
  pathItems: { [e2eHomePath]: [] },
});

const collaboratorUsername = "e2e-collaborator@patricbrc.org";

// The public folder `/workspace/workshop` redirects to.
const workshopPath = workshopWorkspacePath;
const workshopOwner = workshopPath.split("/")[1];

const workshopItems: TupleItem[] = [
  {
    name: "Tutorial Data",
    type: "folder",
    parentPath: workshopPath,
    ownerId: workshopOwner,
    userPermission: "n",
    globalPermission: "r",
  },
  {
    name: "sample_R1.fastq",
    type: "reads",
    parentPath: workshopPath,
    ownerId: workshopOwner,
    size: 1048576,
    userPermission: "n",
    globalPermission: "r",
  },
  {
    name: "assembly.fasta",
    type: "contigs",
    parentPath: workshopPath,
    ownerId: workshopOwner,
    size: 4096,
    userPermission: "n",
    globalPermission: "r",
  },
];

const sharedListingPathItems: Record<string, TupleItem[]> = {
  [e2eHomePath]: defaultHomeItems,
  [`/${e2eUsername}`]: [
    { name: "home", type: "folder", parentPath: `/${e2eUsername}` },
  ],
  "/": [
    // The user's own workspace, which the shared root drops from this
    // listing (it comes from `/<user>`), and one a collaborator shared.
    { name: "home", type: "folder", parentPath: `/${e2eUsername}` },
    {
      name: "Shared Project",
      type: "folder",
      parentPath: `/${collaboratorUsername}`,
      ownerId: collaboratorUsername,
      userPermission: "r",
      globalPermission: "n",
    },
  ],
};

/**
 * The shared root (`/workspace/<user>`) listing the user's own workspace and
 * "Shared Project" (read-only for them), over the home folder's items.
 */
export function buildSharedListingOverrides(
  options: Pick<BuildWorkspaceOverridesOptions, "permissions" | "extraRpc"> = {},
): JsonOverride[] {
  return buildWorkspaceOverrides({
    pathItems: sharedListingPathItems,
    ...options,
  });
}

/**
 * The Share dialog's user search. The app's route answers it from the e2e
 * loopback (`/api/e2e-mock/user`), which a browser-side mock cannot reach.
 */
export const userSearchOverrides: JsonOverride[] = [
  { url: /\/api\/users\/search(?:\?|$)/, method: "GET", passthrough: true },
];

/**
 * The a11y sweep's `needsWorkspace` routes, each listing a populated folder:
 * the home folder, the shared root (it lists `/` and `/<user>`, keeping the
 * user's own folders and those shared with them) and the public workshop
 * folder, read through `/api/workspace/public` like the public root and user
 * folder.
 */
export const workspaceSweepOverrides: JsonOverride[] = [
  {
    url: /\/api\/workspace\/public(?:$|\?)/,
    method: "POST",
    matchBody: (parsed) =>
      (parsed as { method?: string } | null)?.method === "Workspace.ls",
    body: buildBrowserRpcSuccess(
      mockWorkspaceLsResult({
        pathItems: {
          [workshopPath]: workshopItems,
          // `fetchPublicRoot` and `fetchPublicUser` keep the items whose
          // global permission is not "n".
          "/": [
            {
              name: "Public Examples",
              type: "folder",
              parentPath: `/${collaboratorUsername}`,
              ownerId: collaboratorUsername,
              userPermission: "n",
              globalPermission: "r",
            },
          ],
          [`/${e2eUsername}`]: [
            {
              name: "Public Data",
              type: "folder",
              parentPath: `/${e2eUsername}`,
              userPermission: "o",
              globalPermission: "r",
            },
          ],
        },
      }),
    ),
  },
  ...buildSharedListingOverrides(),
];
