import type {
  CopyInput,
  DeleteOptions,
  ListDirectoryInput,
  ListPermissionsResult,
  SearchWorkspaceObjectsInput,
  WorkspaceItem,
  WorkspaceReadOptions,
} from "@/lib/services/workspace/domain";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";
import {
  appendIdGroupContent,
  createIdGroupContent,
  parseIdGroupContent,
  type IdGroupContent,
} from "@/lib/services/workspace/id-group";
import {
  lastSegment,
  withWorkspaceRealm,
} from "@/lib/services/workspace/path-utils";
import { assertNoProtectedFolders } from "@/lib/services/workspace/protected-folders";
import type { ShareChanges } from "@/lib/services/workspace/share-rules";
import type {
  AppendToIdGroupInput,
  ArchiveRequest,
  ArchiveResult,
  CreateIdGroupInput,
  UploadNodeRequest,
  UploadNodeResult,
  WorkspaceRepository,
  WorkspaceTextStart,
} from "@/lib/services/workspace/workspace-repository";

interface WorkspaceMetadata {
  path: string;
  object: WorkspaceItem | null;
  raw: unknown[] | null;
}

type CallRecord =
  | { method: "listDirectory"; input: ListDirectoryInput }
  | { method: "getRaw"; paths: string[]; options?: WorkspaceReadOptions }
  | { method: "listPermissions"; paths: string[] }
  | { method: "setPermissions"; path: string; changes: ShareChanges }
  | { method: "createFolder"; path: string }
  | { method: "createUploadNode"; input: UploadNodeRequest }
  | { method: "saveObject"; path: string; type: string; overwrite?: boolean }
  | { method: "createIdGroup"; input: CreateIdGroupInput }
  | { method: "appendToIdGroup"; input: AppendToIdGroupInput }
  | { method: "readIdGroup"; path: string }
  | { method: "delete"; paths: string[]; options?: DeleteOptions }
  | { method: "copy"; input: CopyInput }
  | { method: "updateObjectType"; path: string; newType: string }
  | { method: "updateAutoMetadata"; paths: string[] }
  | { method: "getDownloadUrls"; paths: string[] }
  | { method: "readTextStart"; path: string; maxBytes: number }
  | { method: "getArchiveUrl"; input: ArchiveRequest }
  | { method: "searchObjects"; input: SearchWorkspaceObjectsInput }
  | { method: "diskUsage"; paths: string[]; recursive: boolean };

export interface InMemoryFixtureItem {
  name: string;
  type: string;
  size?: number;
  ownerId?: string;
  createdAt?: string;
  timestamp?: number;
  userPermission?: string;
  globalPermission?: string;
  userMeta?: Record<string, unknown>;
  content?: unknown;
}

export interface InMemoryFixtures {
  /**
   * Map of directory path -> listing, paths canonical (leading slash, no
   * trailing slash).
   */
  directories?: Record<string, InMemoryFixtureItem[]>;
  permissions?: ListPermissionsResult;
  downloadUrls?: Record<string, string[]>;
  diskUsage?: Record<string, [number, number, number, string]>;
  /** If set, thrown from the matching method on first invocation. */
  errors?: Partial<Record<CallRecord["method"], Error>>;
}

function normalize(path: string): string {
  if (!path) return "/";
  return path.replace(/\/+$/, "").replace(/\/+/g, "/") || "/";
}

function toBrowserItem(
  parent: string,
  fixture: InMemoryFixtureItem,
  index: number,
): WorkspaceItem {
  const parentNormalized = normalize(parent);
  const fullPath =
    parentNormalized === "/"
      ? `/${fixture.name}`
      : `${parentNormalized}/${fixture.name}`;
  const createdAt = fixture.createdAt ?? "2026-01-01T00:00:00Z";
  return {
    id: `${fullPath}#${String(index)}`,
    name: fixture.name,
    path: fullPath,
    type: fixture.type,
    createdAt,
    linkReference: "",
    ownerId: fixture.ownerId ?? "test-user@bvbrc",
    size: fixture.size ?? 0,
    userMeta: fixture.userMeta ?? {},
    autoMeta: {},
    permissions: {
      user: fixture.userPermission ?? "o",
      global: fixture.globalPermission ?? "n",
    },
    timestamp: fixture.timestamp ?? Date.parse(createdAt),
  };
}

// Mirrors the `Workspace.get` tuple layout so `getRaw` answers with the tuples
// the HTTP adapter receives.
function toGetTuple(
  parent: string,
  fixture: InMemoryFixtureItem,
  index: number,
): unknown[] {
  const parentNormalized = normalize(parent);
  const parentWithSlash =
    parentNormalized === "/" ? "/" : `${parentNormalized}/`;
  const createdAt = fixture.createdAt ?? "2026-01-01T00:00:00Z";
  return [
    fixture.name,
    fixture.type,
    parentWithSlash,
    createdAt,
    `${parentWithSlash}${fixture.name}#${String(index)}`,
    fixture.ownerId ?? "test-user@bvbrc",
    fixture.size ?? 0,
    fixture.userMeta ?? {},
    {},
  ];
}

export class InMemoryWorkspaceRepository implements WorkspaceRepository {
  readonly calls: CallRecord[] = [];
  private directories: Record<string, InMemoryFixtureItem[]> = {};
  private permissions: ListPermissionsResult = {};
  private downloadUrls: Record<string, string[]> = {};
  private diskUsageMap: Record<string, [number, number, number, string]> = {};
  private errors: Partial<Record<CallRecord["method"], Error>> = {};
  private uploadNodes = 0;

  constructor(fixtures: InMemoryFixtures = {}) {
    this.load(fixtures);
  }

  load(fixtures: InMemoryFixtures): void {
    this.directories = Object.fromEntries(
      Object.entries(fixtures.directories ?? {}).map(([path, items]) => [
        normalize(path),
        items,
      ]),
    );
    this.permissions = { ...fixtures.permissions };
    this.downloadUrls = fixtures.downloadUrls ?? {};
    this.diskUsageMap = fixtures.diskUsage ?? {};
    this.errors = fixtures.errors ?? {};
  }

  reset(): void {
    this.calls.length = 0;
    this.directories = {};
    this.permissions = {};
    this.downloadUrls = {};
    this.diskUsageMap = {};
    this.errors = {};
    this.uploadNodes = 0;
  }

  private throwIfConfigured(method: CallRecord["method"]): void {
    const err = this.errors[method];
    if (err) {
      this.errors[method] = undefined;
      throw err;
    }
  }

  private run<T>(fn: () => T): Promise<T> {
    try {
      return Promise.resolve(fn());
    } catch (err) {
      return Promise.reject(
        err instanceof Error ? err : new Error(String(err)),
      );
    }
  }

  private buildMetadata(paths: string[]): WorkspaceMetadata[] {
    return paths.map((path) => {
      const normalized = normalize(path);
      const parent = normalize(path.slice(0, path.lastIndexOf("/")) || "/");
      const siblings = this.directories[parent] ?? [];
      const name = lastSegment(normalized);
      const fixtureIndex = siblings.findIndex((f) => f.name === name);
      const fixture = fixtureIndex >= 0 ? siblings[fixtureIndex] : null;
      const object = fixture
        ? toBrowserItem(parent, fixture, fixtureIndex)
        : null;
      const raw = fixture ? [toGetTuple(parent, fixture, fixtureIndex)] : null;
      return { path: normalized, object, raw };
    });
  }

  listDirectory(input: ListDirectoryInput): Promise<WorkspaceItem[]> {
    return this.run(() => {
      this.calls.push({ method: "listDirectory", input });
      this.throwIfConfigured("listDirectory");
      const items = this.directories[normalize(input.path)] ?? [];
      const mapped = items.map((f, i) => toBrowserItem(input.path, f, i));
      const types = input.query?.type;
      const allowed = types && types.length > 0 ? new Set(types) : null;
      const term = input.query?.name?.toLowerCase();
      if (!allowed && !term) return mapped;
      return mapped.filter((item) => {
        if (allowed && !allowed.has(item.type)) return false;
        if (term && !item.name.toLowerCase().includes(term)) return false;
        return true;
      });
    });
  }

  getRaw(paths: string[], options?: WorkspaceReadOptions): Promise<unknown> {
    return this.run(() => {
      this.calls.push({ method: "getRaw", paths, options });
      this.throwIfConfigured("getRaw");
      if (options?.metadataOnly !== false) {
        return this.buildMetadata(paths).map((metadata) => metadata.raw);
      }
      return [
        paths.map((path) => {
          const normalized = normalize(path);
          const parent = normalize(
            normalized.slice(0, normalized.lastIndexOf("/")) || "/",
          );
          const siblings = this.directories[parent] ?? [];
          const name = lastSegment(normalized);
          const index = siblings.findIndex((item) => item.name === name);
          const fixture = index >= 0 ? siblings[index] : null;
          return fixture
            ? [toGetTuple(parent, fixture, index), fixture.content ?? null]
            : [];
        }),
      ];
    });
  }

  listPermissions(paths: string[]): Promise<ListPermissionsResult> {
    return this.run(() => {
      this.calls.push({ method: "listPermissions", paths });
      this.throwIfConfigured("listPermissions");
      const result: ListPermissionsResult = {};
      for (const path of paths) {
        const normalized = normalize(path);
        result[normalized] = this.permissions[normalized] ?? [];
      }
      return result;
    });
  }

  setPermissions(path: string, changes: ShareChanges): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "setPermissions", path, changes });
      this.throwIfConfigured("setPermissions");
      const normalized = normalize(path);
      const stored = this.permissions[normalized] ?? [];
      const globalRow = stored.find(([user]) => user === "global_permission");
      const rows = stored.filter(([user]) => user !== "global_permission");
      for (const { user, permission } of changes.users) {
        const index = rows.findIndex(([existing]) => existing === user);
        if (permission === "n") {
          if (index >= 0) rows.splice(index, 1);
        } else if (index >= 0) {
          rows[index] = [user, permission];
        } else {
          rows.push([user, permission]);
        }
      }
      const global = changes.global ?? globalRow?.[1];
      this.permissions[normalized] =
        global === undefined ? rows : [...rows, ["global_permission", global]];
    });
  }

  createFolder(path: string): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "createFolder", path });
      this.throwIfConfigured("createFolder");
      const normalized = normalize(path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const children = this.directories[parent] ?? [];
      if (!children.find((c) => c.name === name)) {
        children.push({ name, type: "folder" });
        this.directories[parent] = children;
      }
      if (!(normalized in this.directories)) this.directories[normalized] = [];
    });
  }

  createUploadNode(input: UploadNodeRequest): Promise<UploadNodeResult> {
    return this.run(() => {
      this.calls.push({ method: "createUploadNode", input });
      this.throwIfConfigured("createUploadNode");
      // Shaped like Workspace.create's link_reference (a UUID node under the
      // Shock API path) so it passes the upload route's node URL check.
      this.uploadNodes += 1;
      const nodeId = `00000000-0000-4000-8000-${String(this.uploadNodes).padStart(12, "0")}`;
      return {
        linkReference: `https://shock.test/services/shock_api/node/${nodeId}`,
      };
    });
  }

  saveObject(input: {
    path: string;
    type: string;
    content: string;
    overwrite?: boolean;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    return this.run(() => {
      this.calls.push({
        method: "saveObject",
        path: input.path,
        type: input.type,
        overwrite: input.overwrite,
      });
      this.throwIfConfigured("saveObject");
      const normalized = normalize(input.path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const children = this.directories[parent] ?? [];
      const existing = children.findIndex((c) => c.name === name);
      if (existing >= 0 && !input.overwrite) {
        throw new WorkspaceApiError(
          `Cannot overwrite ${normalized}`,
          "Workspace.create",
          { error: { code: -32603 } },
        );
      }
      const fixture = {
        name,
        type: input.type,
        userMeta: input.meta ?? {},
        content: input.content,
      };
      if (existing >= 0) {
        children[existing] = { ...children[existing], ...fixture };
      } else {
        children.push(fixture);
      }
      this.directories[parent] = children;
    });
  }

  createIdGroup(input: CreateIdGroupInput): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "createIdGroup", input });
      this.throwIfConfigured("createIdGroup");
      const path = `${input.path.replace(/\/+$/, "")}/${input.name}`;
      const normalized = normalize(path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const children = this.directories[parent] ?? [];
      if (children.some((item) => item.name === input.name)) {
        throw new WorkspaceApiError(
          `Cannot overwrite ${normalized}`,
          "Workspace.create",
          { error: { code: -32603 } },
        );
      }
      children.push({
        name: input.name,
        type: input.type,
        userMeta: {},
        content: JSON.stringify(
          createIdGroupContent(input.name, input.idField, input.ids),
        ),
      });
      this.directories[parent] = children;
    });
  }

  appendToIdGroup(input: AppendToIdGroupInput): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "appendToIdGroup", input });
      this.throwIfConfigured("appendToIdGroup");
      const normalized = normalize(input.path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const children = this.directories[parent] ?? [];
      const index = children.findIndex((item) => item.name === name);
      if (index < 0) {
        throw new Error(`Workspace ID group not found: ${normalized}`);
      }
      const item = children[index];
      const content = appendIdGroupContent(
        parseIdGroupContent(item.content),
        input.idField,
        input.ids,
      );
      children[index] = { ...item, content: JSON.stringify(content) };
      this.directories[parent] = children;
    });
  }

  readIdGroup(path: string): Promise<IdGroupContent> {
    return this.run(() => {
      this.calls.push({ method: "readIdGroup", path });
      this.throwIfConfigured("readIdGroup");
      const normalized = normalize(path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const item = (this.directories[parent] ?? []).find(
        (child) => child.name === name,
      );
      if (!item) {
        throw new Error(`Workspace ID group not found: ${normalized}`);
      }
      return parseIdGroupContent(item.content);
    });
  }

  delete(paths: string[], options?: DeleteOptions): Promise<void> {
    return this.run(() => {
      assertNoProtectedFolders(paths);
      this.calls.push({ method: "delete", paths, options });
      this.throwIfConfigured("delete");
      for (const path of paths) {
        const normalized = normalize(path);
        const parent = normalize(
          normalized.slice(0, normalized.lastIndexOf("/")) || "/",
        );
        const name = lastSegment(normalized);
        if (parent in this.directories) {
          this.directories[parent] = this.directories[parent].filter(
            (c) => c.name !== name,
          );
        }
        this.directories = Object.fromEntries(
          Object.entries(this.directories).filter(
            ([key]) => key !== normalized,
          ),
        );
      }
    });
  }

  copy(input: CopyInput): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "copy", input });
      this.throwIfConfigured("copy");
      for (const [src, dest] of input.pairs) {
        const srcNormalized = normalize(src);
        const destNormalized = normalize(dest);
        const destParent = normalize(
          destNormalized.slice(0, destNormalized.lastIndexOf("/")) || "/",
        );
        const destName = lastSegment(destNormalized);
        const destSiblings = this.directories[destParent] ?? [];
        if (destSiblings.some((c) => c.name === destName)) {
          throw new WorkspaceApiError(
            `Cannot overwrite ${destNormalized}`,
            "Workspace.copy",
            { error: { code: -32603 } },
          );
        }
        const srcParent = normalize(
          srcNormalized.slice(0, srcNormalized.lastIndexOf("/")) || "/",
        );
        const srcName = lastSegment(srcNormalized);
        const srcSiblings = this.directories[srcParent] ?? [];
        const source = srcSiblings.find((c) => c.name === srcName);
        if (!source) continue;
        destSiblings.push({ ...source, name: destName });
        this.directories[destParent] = destSiblings;

        const clonedKeys: string[] = [];
        if (input.recursive) {
          const srcPrefix = srcNormalized === "/" ? "/" : `${srcNormalized}/`;
          const suffixOffset = srcPrefix.length - 1;
          for (const key of Object.keys(this.directories)) {
            if (key !== srcNormalized && !key.startsWith(srcPrefix)) continue;
            const suffix = key === srcNormalized ? "" : key.slice(suffixOffset);
            const newKey = normalize(`${destNormalized}${suffix}`);
            this.directories[newKey] = this.directories[key].map((c) => ({
              ...c,
            }));
            clonedKeys.push(key);
          }
        }

        if (input.move) {
          this.directories[srcParent] = srcSiblings.filter(
            (c) => c.name !== srcName,
          );
          if (clonedKeys.length > 0) {
            const removed = new Set(clonedKeys);
            this.directories = Object.fromEntries(
              Object.entries(this.directories).filter(
                ([key]) => !removed.has(key),
              ),
            );
          }
        }
      }
    });
  }

  updateObjectType(path: string, newType: string): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "updateObjectType", path, newType });
      this.throwIfConfigured("updateObjectType");
      const normalized = normalize(path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const children = this.directories[parent] ?? [];
      const idx = children.findIndex((c) => c.name === name);
      if (idx >= 0) {
        children[idx] = { ...children[idx], type: newType };
        this.directories[parent] = children;
      }
    });
  }

  updateAutoMetadata(paths: string[]): Promise<void> {
    return this.run(() => {
      this.calls.push({ method: "updateAutoMetadata", paths });
      this.throwIfConfigured("updateAutoMetadata");
    });
  }

  getDownloadUrls(paths: string[]): Promise<string[][]> {
    return this.run(() => {
      this.calls.push({ method: "getDownloadUrls", paths });
      this.throwIfConfigured("getDownloadUrls");
      return paths.map(
        (path) =>
          this.downloadUrls[normalize(path)] ?? [
            `https://shock.test/dl/${normalize(path)}`,
          ],
      );
    });
  }

  readTextStart(path: string, maxBytes: number): Promise<WorkspaceTextStart> {
    return this.run(() => {
      this.calls.push({ method: "readTextStart", path, maxBytes });
      this.throwIfConfigured("readTextStart");
      const normalized = normalize(path);
      const parent = normalize(
        normalized.slice(0, normalized.lastIndexOf("/")) || "/",
      );
      const name = lastSegment(normalized);
      const fixture = (this.directories[parent] ?? []).find(
        (item) => item.name === name,
      );
      if (!fixture) {
        throw new WorkspaceApiError(
          `File not found: ${normalized}`,
          "readTextStart",
          undefined,
        );
      }
      const content = typeof fixture.content === "string" ? fixture.content : "";
      // The route counts UTF-8 bytes, not UTF-16 code units, and a cut with no
      // line end can split a character, which decodes as U+FFFD; `TextDecoder`
      // does the same.
      const bytes = new TextEncoder().encode(content);
      if (bytes.length <= maxBytes) {
        return { text: content, bytes: bytes.length, truncated: false };
      }
      const start = bytes.subarray(0, maxBytes);
      const lineEnd = start.lastIndexOf(0x0a);
      const served = lineEnd > 0 ? start.subarray(0, lineEnd + 1) : start;
      return {
        text: new TextDecoder().decode(served),
        bytes: served.length,
        truncated: true,
      };
    });
  }

  getArchiveUrl(input: ArchiveRequest): Promise<ArchiveResult> {
    return this.run(() => {
      this.calls.push({ method: "getArchiveUrl", input });
      this.throwIfConfigured("getArchiveUrl");
      return [
        `https://shock.test/archive/${input.archiveName}`,
        input.paths.length,
        0,
      ];
    });
  }

  searchObjects(input: SearchWorkspaceObjectsInput): Promise<WorkspaceItem[]> {
    return this.run(() => {
      this.calls.push({ method: "searchObjects", input });
      this.throwIfConfigured("searchObjects");
      const path = input.path ?? "/home/";
      const rootPath = normalize(
        `/${withWorkspaceRealm(input.username)}${path}`,
      );

      const results: WorkspaceItem[] = [];
      const seen = new Set<string>();
      const typeFilter = input.types?.length ? new Set(input.types) : null;
      const nameFilter = input.name?.toLowerCase();
      const visit = (dir: string) => {
        if (seen.has(dir)) return;
        seen.add(dir);
        const children = this.directories[dir] ?? [];
        children.forEach((f, i) => {
          const item = toBrowserItem(dir, f, i);
          const isFolderLike = /folder|job_result|modelfolder|group/.test(
            item.type,
          );
          const typeMatches = !typeFilter || typeFilter.has(item.type);
          const nameMatches =
            !nameFilter || item.name.toLowerCase().includes(nameFilter);
          const hidden = !!input.excludeHidden && item.name.startsWith(".");
          if (!hidden && typeMatches && nameMatches) results.push(item);
          if (isFolderLike && !hidden) visit(item.path);
        });
      };
      visit(rootPath);
      return results;
    });
  }

  diskUsage(
    paths: string[],
    recursive = true,
    _options?: { silent?: boolean },
  ): Promise<[string, number, number, number, string][]> {
    return this.run(() => {
      this.calls.push({ method: "diskUsage", paths, recursive });
      this.throwIfConfigured("diskUsage");
      return paths.map((path) => {
        const key = normalize(path);
        if (key in this.diskUsageMap)
          return [path, ...this.diskUsageMap[key]] as [
            string,
            number,
            number,
            number,
            string,
          ];
        return [path, 0, 0, 0, ""];
      });
    });
  }
}
