"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import type { ShareChanges } from "@/lib/services/workspace/share-rules";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";

export function useShareWorkspace(path: string) {
  const queryClient = useQueryClient();
  const repository = useWorkspaceRepository("authenticated");
  const mutation = useMutation({
    mutationFn: (changes: ShareChanges) =>
      repository.setPermissions(path, changes),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all });
      toast.success("Permissions updated.");
    },
    // A reply lost after the Workspace applied the write is a failure here too, so show what it holds.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all });
    },
  });
  return { save: mutation.mutateAsync, isPending: mutation.isPending };
}
