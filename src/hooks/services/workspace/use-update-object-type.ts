"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { workspaceTypeName } from "@/lib/services/workspace/type-names";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";

export function useUpdateObjectType(onUpdated?: () => void) {
  const queryClient = useQueryClient();
  const repository = useWorkspaceRepository("authenticated");
  return useMutation({
    mutationFn: async ({
      item,
      newType,
    }: {
      item: WorkspaceItem;
      newType: string;
    }) => {
      await repository.updateObjectType(item.path, newType);
    },
    onSuccess: (_, { item, newType }) => {
      void queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all });
      toast.success("Object type updated", {
        description: `${item.name} is now ${workspaceTypeName(newType)}.`,
      });
      onUpdated?.();
    },
    onError: (error) => {
      toast.error("Failed to update object type", {
        description: workspaceErrorMessage(
          error,
          "The Workspace did not change the type.",
        ),
      });
    },
  });
}
