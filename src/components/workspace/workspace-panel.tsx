"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Files } from "lucide-react";
import { toast } from "sonner";

import {
  DetailPanel,
  DetailRow,
  DetailRows,
  PanelBand,
  PanelChip,
  PanelSection,
} from "@/components/detail-panel";
import { getItemFullPath } from "@/components/detail-panel/info-panel-utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { useWorkspaceDu } from "@/hooks/services/workspace/use-workspace-du";
import type { PanelTone } from "@/lib/grid/band-tones";
import { formatInteger } from "@/lib/number-format";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  canEditWorkspaceItem,
  formatDate,
  formatFileSize,
  formatMemberCount,
  formatOwner,
} from "@/lib/services/workspace/helpers";
import { workspaceTypeName } from "@/lib/services/workspace/type-names";
import { editTypeOptions } from "@/lib/services/workspace/types";
import { isFolder, isFolderType } from "@/lib/services/workspace/utils";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { formatUserFacingErrorMessage } from "@/lib/utils";
import {
  getProxyUrl,
  getReportViewerUrl,
  isHtmlFile,
  isViewableType,
} from "./file-viewer/file-viewer-registry";
import {
  WorkspaceItemIcon,
  type FolderIconVariant,
} from "./workspace-item-icon";

function PreviewLoading() {
  return (
    <div className="flex size-full items-center justify-center">
      <Spinner />
    </div>
  );
}

// The viewers (and the text, JSON and image readers behind them) load with the first preview,
// not with the Workspace page.
const WorkspaceFilePreview = dynamic(
  () =>
    import("./file-viewer/workspace-file-preview").then(
      (module) => module.WorkspaceFilePreview,
    ),
  { ssr: false, loading: PreviewLoading },
);

export interface WorkspacePanelProps {
  selection: WorkspaceItem[];
  /** Members per item path, from the folder's permission read: the Shared chip and Members. */
  memberCountByPath?: Record<string, number>;
  /** The user's favorite folders (home only): the Favorite chip. */
  favoritePaths?: string[];
  /** A public workspace: nothing here changes an item. */
  readOnly?: boolean;
  /** Bumped by every open of a file: the Preview section opens if it was collapsed. */
  previewRequest?: number;
}

/**
 * The Workspace's details panel (plan §3.4), the body of the rail-and-panel card: one item's band
 * and its Preview, Details, Sharing and Folder usage sections, or a summary for several. With
 * nothing selected the shell shows its own prompt instead (`WorkspaceShell`'s `emptyPanel`), so
 * this draws nothing. Each item mounts its own sections, so a newly selected one starts with its
 * own open state and reads nothing the last one had open.
 */
export function WorkspacePanel({
  selection,
  memberCountByPath,
  favoritePaths,
  readOnly = false,
  previewRequest = 0,
}: WorkspacePanelProps) {
  if (selection.length > 1) return <SelectionSummary items={selection} />;
  const item = selection.at(0);
  if (!item) return null;
  return (
    <ItemDetails
      key={item.path}
      item={item}
      memberCount={memberCountByPath?.[item.path]}
      favorite={favoritePaths?.includes(item.path) ?? false}
      readOnly={readOnly}
      previewRequest={previewRequest}
    />
  );
}

function itemTone(item: WorkspaceItem): PanelTone {
  if (item.type === "job_result") return "teal";
  return isFolder(item.type) ? "info" : "neutral";
}

function ItemDetails({
  item,
  memberCount,
  favorite,
  readOnly,
  previewRequest,
}: {
  item: WorkspaceItem;
  memberCount: number | undefined;
  favorite: boolean;
  readOnly: boolean;
  previewRequest: number;
}) {
  // The page being browsed, so a report's Back returns to this view.
  const pathname = usePathname();
  const [previewOpen, setPreviewOpen] = useState(true);
  const [seenPreviewRequest, setSeenPreviewRequest] = useState(previewRequest);
  if (previewRequest !== seenPreviewRequest) {
    setSeenPreviewRequest(previewRequest);
    setPreviewOpen(true);
  }
  const [usageOpen, setUsageOpen] = useState(false);
  const isPublic = item.permissions?.global === "r";
  const isShared = (memberCount ?? 0) > 1;
  const owner = formatOwner(item.ownerId ?? "");
  const viewable =
    !isFolderType(item.type) && isViewableType(item.type, item.name);
  let iconVariant: FolderIconVariant = "default";
  if (isPublic) iconVariant = "public";
  else if (favorite) iconVariant = "favorite";
  else if (isShared) iconVariant = "shared";

  return (
    // `fill`: an open Preview grows into the panel's free height.
    <DetailPanel fill>
      <PanelBand
        tone={itemTone(item)}
        emblem={
          <WorkspaceItemIcon
            type={item.type}
            variant={iconVariant}
            className="size-5 text-current"
          />
        }
        kicker={
          <span title={item.type}>
            {`${workspaceTypeName(item.type)} · ${owner}`}
          </span>
        }
        title={item.name}
        chips={
          isPublic || isShared || favorite ? (
            <>
              {isPublic && <PanelChip tone="info">Public</PanelChip>}
              {isShared && <PanelChip tone="teal">Shared</PanelChip>}
              {favorite && <PanelChip tone="warning">Favorite</PanelChip>}
            </>
          ) : undefined
        }
      />
      {viewable && (
        <PanelSection
          title="Preview"
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          grow={previewOpen}
          action={
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                // An HTML file (a job report) opens in the in-app report page, with the navbar
                // and a way back; anything else (PDF, image, text) opens as the file itself.
                const url = isHtmlFile(item.name)
                  ? getReportViewerUrl(item.path, pathname)
                  : getProxyUrl(item.path);
                window.open(url, "_blank", "noopener,noreferrer");
              }}
            >
              <ExternalLink data-icon="inline-start" />
              Open in new tab
            </Button>
          }
        >
          {/* At least 24rem, and the panel's free height in a taller panel (a PDF or a job's
             report reads best large); the panel scrolls when the sections below need room. */}
          <div className="flex flex-1 flex-col px-3 pt-0.5 pb-3">
            <div
              data-slot="workspace-preview-frame"
              className="min-h-96 flex-1 overflow-hidden rounded-md border bg-background"
            >
              {previewOpen && <WorkspaceFilePreview item={item} />}
            </div>
          </div>
        </PanelSection>
      )}
      <PanelSection title="Details">
        <DetailRows>
          <DetailRow label="Type">
            <TypeValue
              item={item}
              editable={!readOnly && canEditWorkspaceItem(item)}
            />
          </DetailRow>
          <DetailRow label="Path" truncateStart copyValue={item.path}>
            {item.path}
          </DetailRow>
          <DetailRow label="Size">
            {formatFileSize(item.size) || "—"}
          </DetailRow>
          <DetailRow label="Owner">{owner}</DetailRow>
          <DetailRow label="Created">
            {formatDate(item.createdAt ?? "") || "—"}
          </DetailRow>
        </DetailRows>
      </PanelSection>
      <PanelSection title="Sharing">
        <DetailRows>
          <DetailRow label="Owner">
            {`${owner}${item.permissions?.user === "o" ? " (me)" : ""} – Owner`}
          </DetailRow>
          <DetailRow label="Members">
            {memberCount === undefined ? "—" : formatMemberCount(memberCount)}
          </DetailRow>
        </DetailRows>
        <p className="-mt-1 pr-3 pb-2.5 pl-6.5 text-xs text-muted-foreground">
          Sharing will be available later.
        </p>
      </PanelSection>
      {isFolder(item.type) && (
        <PanelSection
          title="Folder usage"
          open={usageOpen}
          onOpenChange={setUsageOpen}
        >
          {/* Mounted only while open: the disk usage read is a recursive walk of the folder. */}
          {usageOpen && <FolderUsage path={getItemFullPath(item)} />}
        </PanelSection>
      )}
    </DetailPanel>
  );
}

/** A folder's disk usage, read when its section first opens. */
function FolderUsage({ path }: { path: string }) {
  const usage = useWorkspaceDu(path);
  if (usage.error) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 px-3 pb-3">
        <p className="text-xs text-destructive">
          <span className="font-medium">Folder usage could not be read: </span>
          {formatUserFacingErrorMessage(
            usage.error,
            "The Workspace did not answer.",
          )}
        </p>
        <QueryRetryButton
          retrying={usage.isFetching}
          onRetry={() => {
            void usage.refetch();
          }}
        />
      </div>
    );
  }
  if (usage.data === undefined) {
    return (
      <div className="flex flex-col gap-1.5 pt-1 pr-3 pb-2.5 pl-6.5">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    );
  }
  return (
    <DetailRows>
      <DetailRow label="Disk usage">
        {formatFileSize(usage.data.sizeBytes, { showZero: true })}
      </DetailRow>
      <DetailRow label="Files">{formatInteger(usage.data.files)}</DetailRow>
      <DetailRow label="Folders">{formatInteger(usage.data.folders)}</DetailRow>
    </DetailRows>
  );
}

/**
 * The Type value: the type's plain name, with its id in `title`. A job result keeps its type, and
 * an item the user can edit (outside a public workspace) changes it in place.
 */
function TypeValue({
  item,
  editable,
}: {
  item: WorkspaceItem;
  editable: boolean;
}) {
  if (item.type === "job_result") {
    return (
      <span className="flex flex-col">
        <span title={item.type}>{workspaceTypeName(item.type)}</span>
        <span className="text-2xs font-normal text-muted-foreground">
          A job result keeps its type.
        </span>
      </span>
    );
  }
  if (!editable || isFolderType(item.type)) {
    return <span title={item.type}>{workspaceTypeName(item.type)}</span>;
  }
  return <TypeSelect item={item} />;
}

interface TypeOption {
  value: string;
  label: string;
}

/**
 * The types an item can be set to, the item's own first among them when it is not one, by plain
 * name. Two types that share a name (doc and docx, "Word document") add their ids to tell them
 * apart.
 */
function typeOptions(current: string): TypeOption[] {
  const ids =
    current && !editTypeOptions.includes(current)
      ? [current, ...editTypeOptions]
      : editTypeOptions;
  const names = ids.map(workspaceTypeName);
  return ids
    .map((id, index) => {
      const name = names[index];
      const shared = names.filter((other) => other === name).length > 1;
      return { value: id, label: shared ? `${name} (${id})` : name };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

function TypeSelect({ item }: { item: WorkspaceItem }) {
  const queryClient = useQueryClient();
  const repository = useWorkspaceRepository("authenticated");
  const options = typeOptions(item.type);
  const editType = useMutation({
    mutationFn: async (newType: string) => {
      await repository.updateObjectType(item.path, newType);
    },
    onSuccess: (_, newType) => {
      void queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.all });
      toast.success("Object type updated", {
        description: `${item.name} is now ${workspaceTypeName(newType)}.`,
      });
    },
    onError: (error) => {
      toast.error("Failed to update object type", {
        description: formatUserFacingErrorMessage(
          error,
          "The Workspace did not change the type.",
        ),
      });
    },
  });

  return (
    <span className="-my-0.5 flex min-w-0">
      <Select
        items={options}
        value={editType.isPending ? editType.variables : item.type}
        onValueChange={(value) => {
          if (value && value !== item.type) editType.mutate(value);
        }}
        disabled={editType.isPending}
      >
        <SelectTrigger
          size="sm"
          density="compact-tight"
          aria-label="Type"
          title={item.type}
          className="h-6 w-full max-w-56 min-w-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                title={option.value}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </span>
  );
}

/** Several items: how many, their types, and the size of the files among them. */
function SelectionSummary({ items }: { items: WorkspaceItem[] }) {
  // One chip per type name, toned as that type's band would be.
  const counts = new Map<string, { count: number; tone: PanelTone }>();
  for (const item of items) {
    const name = workspaceTypeName(item.type);
    const entry = counts.get(name);
    counts.set(name, {
      count: (entry?.count ?? 0) + 1,
      tone: entry?.tone ?? itemTone(item),
    });
  }
  const types = [...counts.entries()].sort(
    (a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]),
  );
  const folders = items.filter((item) => isFolderType(item.type)).length;
  const fileBytes = items
    .filter((item) => !isFolderType(item.type))
    .reduce((sum, item) => sum + item.size, 0);
  const folderText =
    folders === 0
      ? ""
      : `, plus ${formatInteger(folders)} ${folders === 1 ? "folder" : "folders"}`;

  return (
    <DetailPanel>
      <PanelBand
        tone="neutral"
        emblem={<Files />}
        kicker="Selection"
        title={`${formatInteger(items.length)} items selected`}
        chips={types.map(([name, { count, tone }]) => (
          <PanelChip key={name} tone={tone}>
            {`${name} · ${formatInteger(count)}`}
          </PanelChip>
        ))}
      />
      <PanelSection title="Summary">
        <DetailRows>
          <DetailRow label="Size">
            {`${formatFileSize(fileBytes, { showZero: true })} in files${folderText}`}
          </DetailRow>
        </DetailRows>
      </PanelSection>
    </DetailPanel>
  );
}
