/**
 * HTTP implementation of `WorkspaceRepository`: a thin wrapper around `rpc()`
 * with parsers from `./parsers.ts`.
 */

import { isRecord, property } from "@/lib/utils";
import type {
  CopyInput,
  DeleteOptions,
  ListDirectoryInput,
  ListPermissionsResult,
  SearchWorkspaceObjectsInput,
  WorkspaceItem,
  WorkspaceReadOptions,
} from "../domain";
import { WorkspaceApiError } from "../domain";
import {
  buildEncodedSegmentPath,
  parsePathSegments,
  withWorkspaceRealm,
} from "../path-utils";
import {
  appendIdGroupContent,
  createIdGroupContent,
  parseIdGroupContent,
  type IdGroupContent,
} from "../id-group";
import type { ShareChanges } from "../share-rules";
import type {
  AppendToIdGroupInput,
  ArchiveRequest,
  ArchiveResult,
  CreateIdGroupInput,
  UploadNodeRequest,
  UploadNodeResult,
  WorkspaceRepository,
  WorkspaceTextStart,
} from "../workspace-repository";
import {
  parseDuResult,
  parseListPermissions,
  parseLsResult,
  parseUploadNode,
} from "./parsers";
import { rpc } from "./rpc";
import { assertNoProtectedFolders } from "../protected-folders";

function getWorkspaceGetPathRaw(
  raw: unknown,
  pathIndex: number,
): unknown[] | null {
  if (!Array.isArray(raw)) return null;
  const pathResults: unknown = raw[0];
  if (!Array.isArray(pathResults)) return null;
  const objectsAtPath: unknown = pathResults[pathIndex];
  return Array.isArray(objectsAtPath) ? objectsAtPath : null;
}

function parseIdGroupEntry(raw: unknown): {
  type: string;
  meta: Record<string, unknown>;
  content: ReturnType<typeof parseIdGroupContent>;
} {
  const entry = getWorkspaceGetPathRaw(raw, 0);
  if (!entry || !Array.isArray(entry[0])) {
    throw new Error(invalidIdGroupResponse);
  }

  const metadata: unknown[] = entry[0];
  const type: unknown = metadata[1];
  const meta: unknown = metadata[7];
  if (typeof type !== "string") {
    throw new Error("Workspace.get returned ID group metadata without a type");
  }
  if (meta !== undefined && !isRecord(meta)) {
    throw new Error("Workspace.get returned invalid ID group metadata");
  }

  return {
    type,
    meta: meta ?? {},
    content: parseIdGroupContent(entry[1]),
  };
}

const invalidIdGroupResponse =
  "Workspace.get returned an invalid ID group response";

/**
 * The `[metadata, data]` of the first object in a Workspace.get result, also
 * from the `{ metadata, data }` and path-keyed shapes older groups answer with.
 */
function legacyIdGroupEntry(raw: unknown): unknown {
  const container: unknown = Array.isArray(raw) ? raw[0] : null;
  if (!container) return null;
  if (Array.isArray(container)) {
    const entry: unknown = container[0];
    if (Array.isArray(entry)) return entry;
    if (isRecord(entry)) {
      if (Array.isArray(entry[0])) return entry[0];
      if (entry.metadata !== undefined && entry.data !== undefined) {
        return [entry.metadata, entry.data];
      }
    }
    return entry;
  }
  if (isRecord(container)) {
    const firstValue = Object.values(container)[0];
    if (Array.isArray(firstValue)) return firstValue[0];
    if (isRecord(firstValue) && "data" in firstValue && "metadata" in firstValue) {
      return [firstValue.metadata, firstValue.data];
    }
  }
  return null;
}

function parseLegacyIdGroupContent(raw: unknown): IdGroupContent {
  const entry = legacyIdGroupEntry(raw);
  if (!entry) throw new Error(invalidIdGroupResponse);
  return parseIdGroupContent(
    Array.isArray(entry) ? entry[1] : property(entry, "data"),
  );
}

export interface HttpWorkspaceRepositoryOptions {
  /** "/api/services/workspace" (default) or "/api/workspace/public". */
  baseUrl?: string;
}

export class HttpWorkspaceRepository implements WorkspaceRepository {
  private readonly baseUrl: string;

  constructor(options: HttpWorkspaceRepositoryOptions = {}) {
    this.baseUrl = options.baseUrl ?? "/api/services/workspace";
  }

  async listDirectory(input: ListDirectoryInput): Promise<WorkspaceItem[]> {
    const { path, silent, ...rest } = input;
    const rawResult = await rpc({
      method: "Workspace.ls",
      params: [{ paths: [path], ...rest }],
      baseUrl: this.baseUrl,
      silent,
    });
    return parseLsResult(rawResult, path);
  }

  async getRaw(
    paths: string[],
    options?: WorkspaceReadOptions,
  ): Promise<unknown> {
    if (paths.length === 0) return [];
    return rpc({
      method: "Workspace.get",
      params: [
        {
          objects: paths,
          metadata_only: options?.metadataOnly ?? true,
        },
      ],
      baseUrl: this.baseUrl,
      silent: options?.silent,
    });
  }

  async listPermissions(paths: string[]): Promise<ListPermissionsResult> {
    if (paths.length === 0) return {};
    const raw = await rpc({
      method: "Workspace.list_permissions",
      params: [{ objects: paths }],
      baseUrl: this.baseUrl,
    });
    return parseListPermissions(raw);
  }

  async setPermissions(path: string, changes: ShareChanges): Promise<void> {
    await rpc({
      method: "Workspace.set_permissions",
      params: [
        {
          path,
          permissions: changes.users.map(({ user, permission }) => [
            user,
            permission,
          ]),
          ...(changes.global === null
            ? {}
            : { new_global_permission: changes.global }),
        },
      ],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async createFolder(path: string): Promise<void> {
    await rpc({
      method: "Workspace.create",
      params: [{ objects: [[path, "Directory"]] }],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async createUploadNode(input: UploadNodeRequest): Promise<UploadNodeResult> {
    const dir = input.directoryPath.endsWith("/")
      ? input.directoryPath
      : `${input.directoryPath}/`;
    const fullPath = dir + input.filename;
    const raw = await rpc({
      method: "Workspace.create",
      params: [
        {
          objects: [[fullPath, input.type, {}, ""]],
          createUploadNodes: true,
        },
      ],
      baseUrl: this.baseUrl,
    });
    const link = parseUploadNode(raw);
    if (!link) {
      throw new Error(
        "Workspace.create did not return a Shock URL (link_reference)",
      );
    }
    return { linkReference: link };
  }

  async saveObject(input: {
    path: string;
    type: string;
    content: string;
    overwrite?: boolean;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await rpc({
      method: "Workspace.create",
      params: [
        {
          objects: [[input.path, input.type, input.meta ?? {}, input.content]],
          overwrite: input.overwrite ? 1 : 0,
        },
      ],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async createIdGroup(input: CreateIdGroupInput): Promise<void> {
    const path = `${input.path.replace(/\/+$/, "")}/${input.name}`;
    await this.saveObject({
      path,
      type: input.type,
      content: JSON.stringify(
        createIdGroupContent(input.name, input.idField, input.ids),
      ),
    });
  }

  async appendToIdGroup(input: AppendToIdGroupInput): Promise<void> {
    const raw = await this.getRaw([input.path], { metadataOnly: false });
    const existing = parseIdGroupEntry(raw);
    const content = appendIdGroupContent(
      existing.content,
      input.idField,
      input.ids,
    );
    await this.saveObject({
      path: input.path,
      type: existing.type,
      content: JSON.stringify(content),
      overwrite: true,
      meta: existing.meta,
    });
  }

  async readIdGroup(
    path: string,
    options?: { signal?: AbortSignal },
  ): Promise<IdGroupContent> {
    const raw = await rpc({
      method: "Workspace.get",
      params: [{ objects: [path], metadata_only: false }],
      baseUrl: this.baseUrl,
      signal: options?.signal,
    });
    return parseLegacyIdGroupContent(raw);
  }

  async delete(paths: string[], options?: DeleteOptions): Promise<void> {
    if (paths.length === 0) return;
    assertNoProtectedFolders(paths);
    await rpc({
      method: "Workspace.delete",
      params: [
        {
          objects: paths,
          force: options?.force ?? true,
          deleteDirectories: options?.deleteDirectories ?? true,
        },
      ],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async copy(input: CopyInput): Promise<void> {
    if (input.pairs.length === 0) return;
    await rpc({
      method: "Workspace.copy",
      params: [
        {
          objects: input.pairs,
          recursive: input.recursive ?? true,
          move: input.move ?? false,
        },
      ],
      baseUrl: this.baseUrl,
      silent: true,
      allowMissingResult: true,
    });
  }

  async updateObjectType(path: string, newType: string): Promise<void> {
    await rpc({
      method: "Workspace.update_metadata",
      params: [{ objects: [[path, {}, newType]] }],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async updateAutoMetadata(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    await rpc({
      method: "Workspace.update_auto_meta",
      params: [{ objects: paths }],
      baseUrl: this.baseUrl,
      allowMissingResult: true,
    });
  }

  async getDownloadUrls(paths: string[]): Promise<string[][]> {
    if (paths.length === 0) return [];
    return rpc<string[][]>({
      method: "Workspace.get_download_url",
      params: [{ objects: paths }],
      baseUrl: this.baseUrl,
    });
  }

  async readTextStart(
    path: string,
    maxBytes: number,
  ): Promise<WorkspaceTextStart> {
    const response = await fetch(
      `/api/workspace/preview/${buildEncodedSegmentPath(parsePathSegments(path))}?maxBytes=${String(maxBytes)}`,
      { credentials: "include" },
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: unknown;
      };
      throw new WorkspaceApiError(
        typeof body.error === "string" && body.error
          ? body.error
          : `HTTP error! status: ${String(response.status)}`,
        "readTextStart",
        body,
        response.status,
      );
    }
    const buffer = await response.arrayBuffer();
    return {
      text: new TextDecoder().decode(buffer),
      bytes: buffer.byteLength,
      truncated: response.headers.get("X-Truncated") === "true",
    };
  }

  async getArchiveUrl(input: ArchiveRequest): Promise<ArchiveResult> {
    return rpc<ArchiveResult>({
      method: "Workspace.get_archive_url",
      params: [
        {
          objects: input.paths,
          recursive: input.recursive,
          archive_name: input.archiveName,
          archive_type: input.archiveType,
        },
      ],
      baseUrl: this.baseUrl,
    });
  }

  async searchObjects(
    input: SearchWorkspaceObjectsInput,
  ): Promise<WorkspaceItem[]> {
    const path = input.path ?? "/home/";
    const fullPath = `/${withWorkspaceRealm(input.username)}${path}`;

    const query: Record<string, unknown> = {};
    if (input.types && input.types.length > 0) query.type = input.types;
    if (input.excludeHidden) {
      query.name = { $regex: "^(?!\\.)" };
      query.path = { $regex: "^(?!\\.|.*/\\.)" };
    }
    if (input.name) query.name = input.name;

    const rawResult = await rpc({
      method: "Workspace.ls",
      params: [
        {
          paths: [fullPath],
          excludeDirectories: false,
          excludeObjects: false,
          recursive: true,
          ...(Object.keys(query).length > 0 ? { query } : {}),
        },
      ],
      baseUrl: this.baseUrl,
    });

    let items = parseLsResult(rawResult, fullPath);
    if (input.types && input.types.length > 0) {
      const allowed = new Set(input.types);
      items = items.filter((obj) => allowed.has(obj.type));
    }
    return items;
  }

  async diskUsage(
    paths: string[],
    recursive = true,
    options?: { silent?: boolean },
  ): Promise<[string, number, number, number, string][]> {
    if (paths.length === 0) return [];
    const raw = await rpc({
      method: "Workspace.du",
      params: [{ paths, recursive }],
      baseUrl: this.baseUrl,
      silent: options?.silent,
    });
    return parseDuResult(raw);
  }
}

/**
 * Default HTTP repository for production; public workspace consumers pass `{
 * baseUrl: "/api/workspace/public" }`.
 */
export const httpWorkspaceRepository = new HttpWorkspaceRepository();
export const publicHttpWorkspaceRepository = new HttpWorkspaceRepository({
  baseUrl: "/api/workspace/public",
});
