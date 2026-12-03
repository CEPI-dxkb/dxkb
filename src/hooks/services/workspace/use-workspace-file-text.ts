"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { previewMaxBytes } from "@/components/workspace/file-viewer/file-viewer-registry";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { workspaceFileTextKey } from "@/lib/services/workspace/workspace-query-keys";
import type { WorkspaceRepository } from "@/lib/services/workspace/workspace-repository";

function fileName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

/**
 * A workspace file's whole text through `/api/workspace/preview`, which cuts a
 * read at `previewMaxBytes`, with the number of bytes read (before decoding).
 * A cut read is an error, never a shorter text: a caller that parses what it
 * gets would otherwise show a partial table as if it were the whole file. A
 * module-level function, so a hook with its own query (one that also checks
 * the size it expects against `bytes`) can share the read.
 */
export async function readWorkspaceFile(
  repository: Pick<WorkspaceRepository, "readTextStart">,
  path: string,
): Promise<{ text: string; bytes: number }> {
  const { text, bytes, truncated } = await repository.readTextStart(
    path,
    previewMaxBytes,
  );
  if (truncated) {
    const limit = String(previewMaxBytes / (1024 * 1024));
    throw new Error(
      `${fileName(path)} is larger than ${limit} MB and was not loaded in full`,
    );
  }
  return { text, bytes };
}

/** `readWorkspaceFile`'s text alone. */
export async function readWorkspaceFileText(
  repository: Pick<WorkspaceRepository, "readTextStart">,
  path: string,
): Promise<string> {
  return (await readWorkspaceFile(repository, path)).text;
}

/**
 * The text of a workspace file, read once and kept for five minutes. `path` is
 * the full workspace path ("/user@realm/home/…"); a `null` path or `enabled:
 * false` reads nothing. Fails with the preview route's own message, or with
 * "<name> is larger than 10 MB and was not loaded in full". Its key is outside
 * the workspace root (`workspaceFileTextKey`), so `invalidateWorkspace` does not
 * read a big file again.
 */
export function useWorkspaceFileText(
  path: string | null,
  enabled = true,
): UseQueryResult<string> {
  const repository = useWorkspaceRepository();
  return useQuery<string>({
    queryKey: workspaceFileTextKey(path ?? ""),
    queryFn: () => readWorkspaceFileText(repository, path ?? ""),
    enabled: enabled && path !== null,
    staleTime: 5 * 60 * 1000,
    // The Retry button is the retry: a failed read shows at once.
    retry: false,
  });
}
