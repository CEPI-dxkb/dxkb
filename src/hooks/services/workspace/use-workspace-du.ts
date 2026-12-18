"use client";

import { useQuery } from "@tanstack/react-query";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";

export interface WorkspaceDuResult {
  sizeBytes: number;
  files: number;
  folders: number;
}

const unreadableReply = "The Workspace returned an unreadable disk usage reply.";

function duResultOf(entries: readonly unknown[]): WorkspaceDuResult {
  if (entries.length === 0) throw new Error(unreadableReply);
  const entry = entries[0];
  if (!Array.isArray(entry)) throw new Error(unreadableReply);
  const fields: readonly unknown[] = entry;
  const [, sizeBytes, files, folders, reportedError] = fields;
  if (typeof reportedError === "string" && reportedError.trim() !== "") {
    throw new Error(reportedError);
  }
  if (
    typeof sizeBytes !== "number" ||
    typeof files !== "number" ||
    typeof folders !== "number"
  ) {
    throw new Error(unreadableReply);
  }
  return { sizeBytes, files, folders };
}

export function useWorkspaceDu(path: string | null) {
  const repository = useWorkspaceRepository("authenticated");
  return useQuery<WorkspaceDuResult>({
    queryKey: workspaceQueryKeys.du(path ?? ""),
    queryFn: async () => {
      if (!path) throw new Error("No folder to read disk usage for.");
      return duResultOf(
        await repository.diskUsage([path], true, { silent: true }),
      );
    },
    enabled: !!path,
    staleTime: 2 * 60 * 1000,
    // A recursive walk can take 30 s, so a failed read is not repeated on its own; the panel's Retry asks again.
    retry: false,
  });
}
