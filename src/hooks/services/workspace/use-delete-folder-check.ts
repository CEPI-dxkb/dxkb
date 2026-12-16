"use client";

import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { getFolderPathsFromItems } from "@/lib/services/workspace/helpers";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";

/**
 * What the Delete dialog knows about the selected folders' contents. Only `empty` lets a delete go
 * without the acknowledgment, `unknown` (a listing failed) requires it beside the failure and its
 * Retry, and Delete stays disabled until `settled` (no listing pending, refetching or paused).
 */
export type DeleteFolderCheck = { settled: boolean } & (
  | { status: "empty" | "checking" | "nonEmpty" }
  | {
      status: "unknown";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
);

function combineFolderChecks(
  results: UseQueryResult<WorkspaceItem[]>[],
): DeleteFolderCheck {
  const settled = !results.some(
    (result) => result.isPending || result.isFetching || result.isPaused,
  );
  const failed = results.filter((result) => result.isError);
  if (failed.length > 0) {
    return {
      settled,
      status: "unknown",
      error: failed[0].error,
      retrying: failed.some((result) => result.isFetching),
      retry: () => {
        for (const result of failed) void result.refetch();
      },
    };
  }
  if (results.some((result) => (result.data?.length ?? 0) > 0)) {
    return { settled, status: "nonEmpty" };
  }
  // A listing held from an earlier open is refetched on every open, and is not trusted to say
  // "empty" until the fresh answer is in.
  if (!settled) return { settled, status: "checking" };
  return { settled, status: "empty" };
}

/**
 * Lists each selected folder while `enabled` (the Delete dialog is open and not deleting), fresh on
 * every open. Disabled, it keeps the last answer, so a closing dialog's text does not change.
 */
export function useDeleteFolderCheck(
  items: readonly WorkspaceItem[],
  enabled: boolean,
): DeleteFolderCheck {
  const repository = useWorkspaceRepository("authenticated");
  return useQueries({
    queries: getFolderPathsFromItems(items).map((path) => ({
      queryKey: workspaceQueryKeys.listPath(path),
      queryFn: () => repository.listDirectory({ path, silent: true }),
      enabled,
      staleTime: 0,
    })),
    combine: combineFolderChecks,
  });
}
