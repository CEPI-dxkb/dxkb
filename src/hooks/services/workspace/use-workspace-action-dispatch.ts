"use client";

import { useMutation, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { formatUserFacingErrorMessage, triggerDownload } from "@/lib/utils";
import {
  expandDownloadPaths,
  getSiblingJobResultPathForDotFolder,
} from "@/lib/services/workspace/helpers";
import { isFolderType } from "@/lib/services/workspace/utils";
import { toggleFavorite } from "@/lib/services/workspace/favorites";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";
import { forbiddenDownloadTypes } from "@/lib/services/workspace/types";

const forbiddenDownloadTypeSet = new Set<string>(forbiddenDownloadTypes);
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { useWorkspaceDialog } from "@/contexts/workspace-dialog-context";
import { getStructureViewerUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import { getGenomeIdsFromGroup } from "@/lib/services/genome";
import { genomeGroupHref } from "@/lib/genome-view/genome-group-href";
import { msaViewerHref } from "@/lib/msa/viewer-url";
import { msaFeatureGroupPrefill } from "@/lib/forms/(protein-tools)/msa-snp-analysis/msa-feature-group-prefill";
import { rerunJob } from "@/lib/rerun-utility";

function openInNewTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

export interface UseWorkspaceActionDispatchOptions {
  currentUser: string;
  myWorkspaceRoot: string;
  queryClient: QueryClient;
  items: WorkspaceItem[];
  isPublic?: boolean;
  defaultJobFolder: string | undefined;
}

export function useWorkspaceActionDispatch({
  currentUser,
  myWorkspaceRoot,
  queryClient,
  items,
  isPublic = false,
  defaultJobFolder,
}: UseWorkspaceActionDispatchOptions) {
  const repository = useWorkspaceRepository(
    isPublic ? "public" : "authenticated",
  );
  const { dispatch } = useWorkspaceDialog();
  const router = useRouter();

  const viewGroupMutation = useMutation({
    mutationFn: async (groupPath: string) =>
      genomeGroupHref(await getGenomeIdsFromGroup(groupPath)),
    onSuccess: (result) => {
      if (result.ok) {
        router.push(result.href);
      } else {
        toast.error(result.message);
      }
    },
    onError: (err) => {
      toast.error(formatUserFacingErrorMessage(err, "Failed to open genome group."));
    },
  });

  const favoriteMutation = useMutation({
    mutationFn: async (folderPath: string) => {
      return toggleFavorite(myWorkspaceRoot, folderPath);
    },
    onSuccess: (added, folderPath) => {
      void queryClient.invalidateQueries({
        queryKey: workspaceQueryKeys.favorites(myWorkspaceRoot),
      });
      toast.success(added ? "Added to favorites" : "Removed from favorites", {
        description: folderPath,
      });
    },
    onError: (err) => {
      toast.error(workspaceErrorMessage(err, "Failed to update favorites."));
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async ({
      mappedPaths,
      downloadable,
    }: {
      mappedPaths: string[];
      downloadable: WorkspaceItem[];
    }) => {
      const urlArrays = await repository.getDownloadUrls(mappedPaths);
      return { urlArrays, downloadable };
    },
    onSuccess: ({ urlArrays, downloadable }) => {
      for (let i = 0; i < urlArrays.length; i++) {
        const url = urlArrays[i]?.[0];
        if (!url) continue;
        triggerDownload(url, downloadable[i]?.name ?? "download");
      }
    },
    onError: (err) => {
      toast.error(workspaceErrorMessage(err, "Download failed."));
    },
  });

  const { mutate: favoriteMutate } = favoriteMutation;
  const { mutate: downloadMutate } = downloadMutation;
  const { mutate: viewGroupMutate } = viewGroupMutation;

  const handleAction = (actionId: string, selection: WorkspaceItem[]) => {
    if (actionId === "delete") {
      dispatch({ type: "OPEN_DELETE", items: selection });
      return;
    }
    if (actionId === "copy") {
      dispatch({ type: "OPEN_COPY", items: selection, mode: "copy" });
      return;
    }
    if (actionId === "move") {
      dispatch({ type: "OPEN_COPY", items: selection, mode: "move" });
      return;
    }
    if (actionId === "editType") {
      const single = selection.at(0);
      if (single?.path) {
        dispatch({ type: "OPEN_EDIT_TYPE", item: single });
      }
      return;
    }
    if (actionId === "share") {
      const single = selection.at(0);
      if (selection.length === 1 && single?.path) {
        dispatch({ type: "OPEN_SHARE", item: single });
      }
      return;
    }
    if (actionId === "view") {
      const single = selection.at(0);
      if (single?.path && single.type === "genome_group") {
        viewGroupMutate(single.path);
      }
      return;
    }
    if (actionId === "viewer3d") {
      const single = selection.at(0);
      if (single?.path) {
        openInNewTab(getStructureViewerUrl(single.path));
      }
      return;
    }
    if (actionId === "msaViewer") {
      const single = selection.at(0);
      if (single?.path) {
        openInNewTab(msaViewerHref(single.path));
      }
      return;
    }
    if (actionId === "msaService") {
      const single = selection.at(0);
      if (single?.path && single.type === "feature_group") {
        const launch = rerunJob(
          msaFeatureGroupPrefill(single.path, defaultJobFolder),
          "MSA",
        );
        if (launch.status !== "opened") toast.error(launch.message);
      }
      return;
    }
    if (actionId === "favorite") {
      const single = selection.at(0);
      if (
        !currentUser ||
        !myWorkspaceRoot ||
        !single?.path ||
        single.type !== "folder"
      ) {
        return;
      }
      favoriteMutate(single.path);
      return;
    }
    if (actionId !== "download") return;
    const downloadable = selection.filter(
      (item) =>
        Boolean(item.path) &&
        !forbiddenDownloadTypeSet.has(item.type.toLowerCase()),
    );
    if (downloadable.length === 0) {
      toast.error("Nothing to download for this selection.", {
        description:
          "Some object types are not downloadable. Try selecting files or standard folders.",
      });
      return;
    }

    const mappedPaths = expandDownloadPaths(downloadable, items);
    const singleFile =
      downloadable.length === 1 && !isFolderType(downloadable[0]?.type ?? "");
    if (singleFile) {
      downloadMutate({ mappedPaths, downloadable });
      return;
    }
    const single = downloadable.length === 1 ? downloadable[0] : null;
    const singleType = (single?.type ?? "").toLowerCase();
    const defaultName =
      singleType === "job_result"
        ? (single?.name ?? "").replace(/^\./, "").trim() || "archive"
        : single?.name != null && single.name.startsWith(".")
          ? (
              getSiblingJobResultPathForDotFolder(single.path, items)
                ?.split("/")
                .filter(Boolean)
                .pop() ?? single.name.replace(/^\./, "")
            ).trim() || "archive"
          : single?.name != null
            ? single.name.trim() || "archive"
            : "archive";

    dispatch({
      type: "OPEN_DOWNLOAD_OPTIONS",
      paths: mappedPaths,
      defaultName,
    });
  };

  return {
    handleAction,
    favoriteMutate: favoriteMutation.mutate,
    isDownloading: downloadMutation.isPending,
    isFavoriting: favoriteMutation.isPending,
    isViewingGroup: viewGroupMutation.isPending,
  };
}
