"use client";

import type { ReactNode, RefObject } from "react";
import { AlertCircle, Star } from "lucide-react";
import { PageHeader } from "@/components/headers/page-header";
import { GridCard } from "@/components/shared/grid/grid-card";
import {
  GridFooter,
  GridFooterSummary,
} from "@/components/shared/grid/grid-footer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHelpButton } from "@/components/views/page-help-button";
import { formatInteger } from "@/lib/number-format";
import { cn } from "@/lib/utils";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { publicWorkspacesLabel } from "@/lib/services/workspace/path-utils";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";
import type {
  WorkspaceOpenSource,
  WorkspaceSortConfig,
  WorkspaceViewMode,
} from "@/types/workspace-browser";
import { JobMetadataCard } from "./job-metadata-card";
import { WorkspaceFooter } from "./workspace-footer";
import { WorkspaceCrumbs, workspaceTitle } from "./workspace-breadcrumbs";
import {
  WorkspaceDataTable,
  type WorkspaceDataTableHandle,
} from "./workspace-file-table";
import { preloadWorkspacePanel } from "./lazy-workspace-panel";
import { WorkspaceShell } from "./workspace-shell";
import { WorkspaceToolbar } from "./workspace-toolbar";
import { workspaceActions } from "./workspace-action-bar";
import type { WorkspaceDialogKind } from "./lazy-workspace-dialogs";

const loadingNoun = { one: "item", many: "items" };

/**
 * Which header the skeleton stands in for, since below `sm` the loaded card's height depends on
 * it: the crumbs row shows in a folder, the favorite star takes a row of its own in the home
 * folder, and the shared list has neither.
 */
function headerSkeletonPlace(
  viewMode: "home" | "shared",
  path: string,
): "homeRoot" | "homeFolder" | "sharedRoot" | "sharedFolder" {
  const inFolder = path.split("/").some(Boolean);
  if (viewMode === "home") return inFolder ? "homeFolder" : "homeRoot";
  return inFolder ? "sharedFolder" : "sharedRoot";
}

/**
 * The page while a folder resolves, laid out as the loaded page is (below), so nothing moves when
 * it arrives: the header card's height, then the row with the table card (a toolbar strip, the
 * table's skeleton rows and the footer, as tall as the loaded ones) in the real `WorkspaceShell`,
 * open or closed as the user left it (an open panel shows its empty state, at the saved split),
 * with a placeholder per rail tile.
 */
export function WorkspaceBrowserLoading({
  path,
  username,
  viewMode,
  sort,
}: {
  path: string;
  username: string;
  viewMode: "home" | "shared";
  sort: WorkspaceSortConfig;
}) {
  const place = headerSkeletonPlace(viewMode, path);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-w-0 shrink-0 px-gutter pt-flow">
        {/* The PageHeader card's height, so the page does not move when it arrives: below `sm`
            by place, with the title as one line (a long folder name that wraps still grows the
            loaded card); from `sm` the title-only 78px. */}
        <Skeleton
          className={cn(
            "w-full rounded-lg sm:h-19.5",
            place === "homeRoot" && "h-26.5",
            place === "homeFolder" && "h-30.5",
            place === "sharedRoot" && "h-17.5",
            place === "sharedFolder" && "h-21.5",
          )}
        />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden px-gutter py-flow">
        <WorkspaceShell
          selectedItems={[]}
          tiles={
            // As `WorkspaceActionBar` lays its tiles out: one 60px square each.
            <div className="flex flex-col items-center gap-1 max-md:flex-row">
              {workspaceActions.map((action) => (
                <Skeleton
                  key={action.id}
                  className="size-15 shrink-0 rounded-lg"
                />
              ))}
            </div>
          }
        >
          <GridCard
            toolbar={
              // The one-line toolbar's strip: 44px and its border.
              <div className="shrink-0 border-b">
                <div className="flex min-h-11 items-center p-1.5">
                  <Skeleton className="h-8 w-full max-w-sm rounded" />
                </div>
              </div>
            }
            footer={
              <GridFooter
                summary={
                  <GridFooterSummary
                    state="loading"
                    from={0}
                    to={0}
                    total={0}
                    noun={loadingNoun}
                  />
                }
              />
            }
          >
            <div className="min-h-0 flex-1">
              <WorkspaceDataTable
                items={[]}
                isLoading={true}
                path={path}
                sort={sort}
                onSortChange={() => undefined}
                viewMode={viewMode}
                username={username}
                bare
              />
            </div>
          </GridCard>
        </WorkspaceShell>
      </div>
    </div>
  );
}

type WorkspaceBrowserView = WorkspaceBrowserPresentationProps["view"];

function loadErrorTitle(view: WorkspaceBrowserView, path: string): string {
  const atRoot = path.split("/").filter(Boolean).length === 0;
  if (view.kind === "jobResult") return "Couldn't load these job results";
  if (view.kind === "public") {
    return atRoot ? `Couldn't load ${publicWorkspacesLabel}` : "Couldn't load this folder";
  }
  if (view.kind === "shared" && view.atRoot) return "Couldn't load your workspaces";
  if (view.kind === "home" && atRoot) return "Couldn't load your home folder";
  return "Couldn't load this folder";
}

interface WorkspaceBrowserPresentationProps {
  selectedItems: WorkspaceItem[];
  actionBar: ReactNode;
  dialogs: ReactNode;
  notFoundDialog: ReactNode;
  path: string;
  username: string;
  itemCount: number | undefined;
  currentUsername: string;
  /**
   * The signed-in user's workspace username (`workspaceUsername()`, with its realm): the table's
   * Owner column reads "me" for the items it owns.
   */
  currentOwnerId: string;
  workspaceRootUsername?: string;
  workspaceGuideUrl: string;
  toolbar: {
    searchQuery: string;
    onSearchChange: (query: string) => void;
    typeFilter: string;
    onTypeFilterChange: (type: string) => void;
    typeCounts: Readonly<Record<string, number>>;
    showHiddenFiles: boolean;
    onShowHiddenFilesChange: (show: boolean) => void;
    onNewFolder?: () => void;
    onUpload?: () => void;
    /** Files dropped on the table card; present exactly where `onUpload` is. */
    onFilesDropped?: (files: File[]) => void;
    onNewWorkspace?: () => void;
    /** A dialog a toolbar control opened that is still loading its chunk. */
    busyDialog?: WorkspaceDialogKind;
  };
  /** A search or the Type filter hides items; the table's empty row offers to clear them. */
  filtered: boolean;
  onClearFilters: () => void;
  footer: {
    /** Items the table can show before the search and the Type filter. */
    total: number;
    /** `dataUpdatedAt` of the listing; 0 before the first read. */
    updatedAt: number;
    refreshing: boolean;
    onRefresh: () => void;
  };
  error: Error | null;
  hasLoadedItems: boolean;
  retrying: boolean;
  onRetry: () => void;
  view:
    | { kind: "home" }
    | { kind: "shared"; atRoot: boolean }
    | { kind: "public" }
    | {
        kind: "jobResult";
        source: "home" | "shared";
        /** The job's dot folder, where its items live (the table's links go into it). */
        basePath: string | undefined;
        resolvedJobMeta: ResolvedPathObject | null;
        annotationGenomeId: string | null;
      };
  tableRef: RefObject<WorkspaceDataTableHandle | null>;
  items: WorkspaceItem[];
  isLoading: boolean;
  sort: WorkspaceSortConfig;
  onSortChange: (sort: WorkspaceSortConfig) => void;
  sharedRootUsername?: string;
  memberCountByPath?: Record<string, number>;
  favoritePaths?: string[];
  isCurrentFolderFavorite?: boolean;
  isFavoritingCurrentFolder?: boolean;
  onToggleCurrentFolderFavorite?: () => void;
  selectedPaths: string[];
  onSelect: (
    item: WorkspaceItem,
    modifiers?: { ctrlOrMeta: boolean; shift: boolean },
  ) => void;
  onItemDoubleClick: (item: WorkspaceItem, source: WorkspaceOpenSource) => void;
  onClearSelection: () => void;
  onSelectAll: () => void;
  /** Bumped by an Enter-opened preview: the details panel's heading takes focus. */
  panelOpenRequest: number;
  /** Bumped by every open of a file: the panel's Preview section opens if it was collapsed. */
  previewRequest: number;
}

export function WorkspaceBrowserPresentation({
  selectedItems,
  actionBar,
  dialogs,
  notFoundDialog,
  path,
  username,
  itemCount,
  currentUsername,
  currentOwnerId,
  workspaceRootUsername,
  workspaceGuideUrl,
  toolbar,
  filtered,
  onClearFilters,
  footer,
  error,
  hasLoadedItems,
  retrying,
  onRetry,
  view,
  tableRef,
  items,
  isLoading,
  sort,
  onSortChange,
  sharedRootUsername,
  memberCountByPath,
  favoritePaths,
  isCurrentFolderFavorite,
  isFavoritingCurrentFolder,
  onToggleCurrentFolderFavorite,
  selectedPaths,
  onSelect,
  onItemDoubleClick,
  onClearSelection,
  onSelectAll,
  panelOpenRequest,
  previewRequest,
}: WorkspaceBrowserPresentationProps) {
  const isJobResultView = view.kind === "jobResult";
  const breadcrumbMode =
    view.kind === "jobResult"
      ? view.source
      : view.kind === "shared" && view.atRoot
        ? "root"
        : view.kind;
  const tableViewMode: WorkspaceViewMode =
    view.kind === "jobResult" ? view.source : view.kind;

  const isSharedRoot = view.kind === "shared" && view.atRoot;
  const errorTitle = loadErrorTitle(view, path);
  const errorMessage = error
    ? workspaceErrorMessage(error, "The workspace service returned an error.")
    : "";
  // A failed read holding no items: the table's one row and the footer say so, and the message
  // is the card Alert's alone. Items a failed refresh left stay drawn, with their count.
  const loadFailed = error !== null && !hasLoadedItems;

  const table = (
    <WorkspaceDataTable
      ref={tableRef}
      items={items}
      isLoading={isLoading}
      path={path}
      sort={sort}
      onSortChange={onSortChange}
      viewMode={tableViewMode}
      username={username}
      sharedRootUsername={sharedRootUsername}
      basePath={view.kind === "jobResult" ? view.basePath : undefined}
      memberCountByPath={isJobResultView ? undefined : memberCountByPath}
      favoritePaths={isJobResultView ? undefined : favoritePaths}
      selectedPaths={selectedPaths}
      onSelect={onSelect}
      onItemDoubleClick={onItemDoubleClick}
      onClearSelection={onClearSelection}
      onSelectAll={onSelectAll}
      loadFailed={loadFailed}
      onClearFilters={filtered ? onClearFilters : undefined}
      onUpload={toolbar.onUpload}
      // The Created column reads relative to the listing's fetch (0 before the first read).
      listedAt={footer.updatedAt > 0 ? footer.updatedAt : undefined}
      currentOwnerId={currentOwnerId || undefined}
      bare
    />
  );

  const headerInput = {
    mode: breadcrumbMode,
    path,
    username,
    currentUsername,
    workspaceRootUsername,
  } as const;

  const loadAlert =
    error ? (
      <div className="shrink-0 border-b p-1.5">
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>{errorTitle}</AlertTitle>
          <AlertDescription>
            <p>{errorMessage}</p>
            <QueryRetryButton retrying={retrying} onRetry={onRetry} />
          </AlertDescription>
        </Alert>
      </div>
    ) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-w-0 shrink-0 px-gutter pt-flow">
        <PageHeader
          entityType="Workspace"
          title={workspaceTitle(headerInput)}
          crumbs={<WorkspaceCrumbs {...headerInput} />}
          meta={
            itemCount === undefined ? undefined : (
              <span className="text-sm whitespace-nowrap text-muted-foreground">
                {formatInteger(itemCount)} {itemCount === 1 ? "item" : "items"}
              </span>
            )
          }
          actions={
            onToggleCurrentFolderFavorite ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleCurrentFolderFavorite}
                disabled={isFavoritingCurrentFolder}
                aria-label={
                  isCurrentFolderFavorite
                    ? "Remove from favorites"
                    : "Add to favorites"
                }
              >
                <Star
                  className={cn(
                    "size-4",
                    isCurrentFolderFavorite
                      ? "fill-highlight text-highlight"
                      : "text-muted-foreground",
                  )}
                />
              </Button>
            ) : undefined
          }
          help={<PageHelpButton guideUrl={workspaceGuideUrl} compact />}
        />
      </div>
      {isJobResultView && view.resolvedJobMeta && (
        <div className="shrink-0 px-gutter pt-flow">
          <JobMetadataCard
            resolvedJobMeta={view.resolvedJobMeta}
            annotationGenomeId={view.annotationGenomeId}
            className="px-4"
          />
        </div>
      )}
      {/* The table card and the rail-and-panel card: on the gutter both sides (the rail card
          ends where the header card does) and one flow above and below, as the Jobs row is. */}
      <div className="flex min-h-0 flex-1 overflow-hidden px-gutter py-flow">
        <WorkspaceShell
          selectedItems={selectedItems}
          tiles={actionBar}
          memberCountByPath={isJobResultView ? undefined : memberCountByPath}
          favoritePaths={isJobResultView ? undefined : favoritePaths}
          readOnly={view.kind === "public"}
          openRequest={panelOpenRequest}
          previewRequest={previewRequest}
        >
          <GridCard
            toolbar={
              <WorkspaceToolbar
                searchQuery={toolbar.searchQuery}
                onSearchChange={toolbar.onSearchChange}
                typeFilter={toolbar.typeFilter}
                onTypeFilterChange={toolbar.onTypeFilterChange}
                typeCounts={toolbar.typeCounts}
                showHiddenFiles={toolbar.showHiddenFiles}
                onShowHiddenFilesChange={toolbar.onShowHiddenFilesChange}
                onNewFolder={toolbar.onNewFolder}
                onUpload={toolbar.onUpload}
                isAtRoot={isSharedRoot}
                onNewWorkspace={toolbar.onNewWorkspace}
                isJobResult={isJobResultView}
                busyDialog={toolbar.busyDialog}
              />
            }
            alert={loadAlert}
            onFilesDropped={toolbar.onFilesDropped}
            dropLabel={`Drop files to upload to ${workspaceTitle(headerInput)}`}
            footer={
              <WorkspaceFooter
                status={isLoading ? "loading" : loadFailed ? "error" : "ready"}
                shown={items.length}
                total={footer.total}
                filtered={filtered}
                selectedCount={selectedPaths.length}
                onClearSelection={onClearSelection}
                updatedAt={footer.updatedAt}
                refreshing={footer.refreshing}
                onRefresh={footer.onRefresh}
              />
            }
          >
            {/* The details panel's chunk starts once the table is pointed at or focused, ahead of
                the first selection (the page's table autofocus starts it after the first paint). */}
            <div
              className="min-h-0 flex-1"
              onPointerEnter={() => {
                void preloadWorkspacePanel();
              }}
              onFocus={() => {
                void preloadWorkspacePanel();
              }}
            >
              {table}
            </div>
          </GridCard>
        </WorkspaceShell>
      </div>
      {dialogs}
      {notFoundDialog}
    </div>
  );
}
