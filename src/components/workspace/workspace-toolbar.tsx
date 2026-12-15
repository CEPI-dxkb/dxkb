"use client";

import { useId, useState, type ReactNode } from "react";
import { Eye, FolderPlus, HardDrive, Upload } from "lucide-react";
import {
  GridSearchInput,
  GridToolbar,
  GridToolbarFoldable,
} from "@/components/shared/grid/grid-toolbar";
import {
  GridToolbarOverflowItems,
  GridToolbarOverflowMenu,
} from "@/components/shared/grid/grid-toolbar-overflow";
import { useFileTableColumnControls } from "@/components/shared/file-table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LazyColumnsMenu } from "@/components/views/collection-filters/lazy-columns-menu";
import { WorkspaceFilters, WorkspaceTypePill } from "./workspace-filters";
import {
  preloadWorkspaceDialog,
  type WorkspaceDialogKind,
} from "./lazy-workspace-dialogs";
import {
  workspaceColumnOptions,
  workspaceLayoutKey,
} from "./workspace-table-columns";

const noWriteAccess = "You can only add files to folders you own or can edit";
const jobResultReason = "Job results always show every output";
/** Why a job's output folder takes no new file or folder, whoever owns it. */
const jobResultWriteReason = "Job results are read-only";

interface WorkspaceToolbarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  /** "all", or the one item type shown. */
  typeFilter: string;
  onTypeFilterChange: (type: string) => void;
  /** Items per type, counted from the loaded items, for the Type filter. */
  typeCounts: Readonly<Record<string, number>>;
  showHiddenFiles: boolean;
  onShowHiddenFilesChange: (show: boolean) => void;
  /** Absent when the folder is not writable. */
  onNewFolder?: () => void;
  /** Absent when the folder is not writable. */
  onUpload?: () => void;
  /** The shared workspace list, where a workspace is the only thing to add. */
  isAtRoot?: boolean;
  onNewWorkspace?: () => void;
  /**
   * A job's output folder: search, Type and Hidden files are off, since it always shows every
   * output, and Upload and New folder (absent there) say the folder is read-only.
   */
  isJobResult?: boolean;
  /**
   * The open dialog whose chunk is still loading: the control that opened it (its button, or
   * More actions when a menu item did) shows a spinner and stays usable.
   */
  busyDialog?: WorkspaceDialogKind;
}

/**
 * A folder action: labelled from `@3xl`, its icon alone below (the label stays its name), with a
 * tooltip saying what it does, or why it is off. What it does is also its description, since the
 * tooltip is visual only.
 */
function ToolbarButton({
  icon,
  label,
  title,
  onClick,
  disabled,
  unavailableReason,
  variant = "outline",
  dialog,
  busy = false,
}: {
  icon: ReactNode;
  label: string;
  title?: string;
  onClick?: () => void;
  disabled?: boolean;
  unavailableReason?: string;
  variant?: "default" | "outline";
  /** The dialog it opens, which starts loading when the pointer or the focus reaches it. */
  dialog?: WorkspaceDialogKind;
  /** The dialog it opened is still loading: a spinner for its icon. */
  busy?: boolean;
}) {
  const hintId = useId();
  const preload =
    dialog && !disabled
      ? () => {
          preloadWorkspaceDialog(dialog);
        }
      : undefined;
  const button = (
    <Button
      variant={variant}
      size="foldable"
      onClick={onClick}
      disabled={disabled}
      onPointerEnter={preload}
      onFocus={preload}
      aria-describedby={title && !unavailableReason ? hintId : undefined}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <Spinner aria-hidden className="size-4" data-icon="inline-start" />
      ) : (
        icon
      )}
      <span data-label>{label}</span>
    </Button>
  );
  const tip = unavailableReason ? `${label}: ${unavailableReason}` : title;
  if (!tip) return button;
  return (
    <TooltipProvider>
      <Tooltip>
        {unavailableReason ? (
          // A disabled button takes no focus, so the wrapper is the tab stop that opens the
          // reason from the keyboard. The tooltip is visual only, so the wrapper also carries the
          // reason as its name.
          <TooltipTrigger
            render={
              <span
                className="inline-flex"
                tabIndex={0}
                role="group"
                aria-label={tip}
              />
            }
          >
            {button}
          </TooltipTrigger>
        ) : (
          <>
            <TooltipTrigger render={button} />
            <span id={hintId} className="sr-only">
              {title}
            </span>
          </>
        )}
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** A control that is off for a reason: the reason is its description and a tooltip beside it. */
function WithReason({
  label,
  reason,
  reasonId,
  children,
}: {
  label: string;
  reason?: string;
  reasonId: string;
  children: ReactNode;
}) {
  if (!reason) return children;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          // A disabled control takes no focus, so the wrapper is the tab stop that opens the
          // reason from the keyboard, and its name is the control and the reason.
          <span
            className="inline-flex rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            tabIndex={0}
            role="group"
            aria-label={`${label}: ${reason}`}
          />
        }
      >
        {children}
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{reason}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The table card's top strip: search, Filters (Type), the Hidden files switch and the Type
 * pill, then Columns and the folder actions at the row's end. One line at every width, so the
 * details panel never moves the rows (`GridToolbar`'s `oneLine`). The folder's primary actions
 * fold last: under `@4xl` (56rem, the narrowest card that holds them all with a long Type pill)
 * Hidden files moves into "More actions", which is marked while it is on; under `@3xl` the folder
 * actions show their icons alone; under `@xl` Filters and Columns do too; under `@sm` the folder
 * actions move into "More actions" as well. Refresh is the footer's Updated button.
 */
export function WorkspaceToolbar({
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  typeCounts,
  showHiddenFiles,
  onShowHiddenFilesChange,
  onNewFolder,
  onUpload,
  isAtRoot = false,
  onNewWorkspace,
  isJobResult = false,
  busyDialog,
}: WorkspaceToolbarProps) {
  const columnControls = useFileTableColumnControls(
    workspaceLayoutKey,
    workspaceColumnOptions,
  );
  const filtersReasonId = useId();
  const hiddenReasonId = useId();
  const hiddenSwitchId = useId();
  const reason = isJobResult ? jobResultReason : undefined;
  // A job's output folder is read-only whoever owns it, so it does not give the ownership reason.
  const writeReason = isJobResult ? jobResultWriteReason : noWriteAccess;
  // Which dialog a More actions item opened last (a button press clears it), so a dialog still
  // loading shows busy on the control the user pressed.
  const [menuOpened, setMenuOpened] = useState<WorkspaceDialogKind | null>(
    null,
  );
  const menuBusy = busyDialog !== undefined && busyDialog === menuOpened;
  const buttonBusy = (kind: WorkspaceDialogKind) =>
    busyDialog === kind && !menuBusy;
  const fromButton = (action?: () => void) =>
    action &&
    (() => {
      setMenuOpened(null);
      action();
    });
  const fromMenu = (kind: WorkspaceDialogKind, action?: () => void) =>
    action &&
    (() => {
      setMenuOpened(kind);
      action();
    });

  const folderActions = isAtRoot ? (
    <ToolbarButton
      icon={<HardDrive className="size-4" data-icon="inline-start" />}
      label="New workspace"
      title="Create a new workspace directory"
      onClick={fromButton(onNewWorkspace)}
      disabled={!onNewWorkspace}
      variant="default"
      dialog="createWorkspace"
      busy={buttonBusy("createWorkspace")}
    />
  ) : (
    <>
      <ToolbarButton
        icon={<Upload className="size-4" data-icon="inline-start" />}
        label="Upload"
        title={onUpload ? "Upload a file to the workspace" : undefined}
        onClick={fromButton(onUpload)}
        disabled={!onUpload}
        unavailableReason={onUpload ? undefined : writeReason}
        variant="default"
        dialog="upload"
        busy={buttonBusy("upload")}
      />
      <ToolbarButton
        icon={<FolderPlus className="size-4" data-icon="inline-start" />}
        label="New folder"
        title={onNewFolder ? "Create a new folder" : undefined}
        onClick={fromButton(onNewFolder)}
        disabled={!onNewFolder}
        unavailableReason={onNewFolder ? undefined : writeReason}
        dialog="createFolder"
        busy={buttonBusy("createFolder")}
      />
    </>
  );

  // What the folded menu can open, loaded when the pointer or the focus reaches its trigger.
  const menuDialogs: WorkspaceDialogKind[] = isAtRoot
    ? onNewWorkspace
      ? ["createWorkspace"]
      : []
    : [
        ...(onUpload ? (["upload"] as const) : []),
        ...(onNewFolder ? (["createFolder"] as const) : []),
      ];
  const preloadMenuDialogs = () => {
    for (const kind of menuDialogs) preloadWorkspaceDialog(kind);
  };

  const menuItems = isAtRoot ? (
    <DropdownMenuItem
      onClick={fromMenu("createWorkspace", onNewWorkspace)}
      disabled={!onNewWorkspace}
    >
      <HardDrive />
      New workspace
    </DropdownMenuItem>
  ) : (
    <>
      <GridToolbarOverflowItems name="folder-actions">
        <DropdownMenuGroup>
          {(!onNewFolder || !onUpload) && (
            <DropdownMenuLabel>{writeReason}</DropdownMenuLabel>
          )}
          <DropdownMenuItem
            onClick={fromMenu("upload", onUpload)}
            disabled={!onUpload}
          >
            <Upload />
            Upload
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={fromMenu("createFolder", onNewFolder)}
            disabled={!onNewFolder}
          >
            <FolderPlus />
            New folder
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
      </GridToolbarOverflowItems>
      <DropdownMenuGroup>
        {reason && <DropdownMenuLabel>{reason}</DropdownMenuLabel>}
        <DropdownMenuCheckboxItem
          checked={showHiddenFiles}
          disabled={isJobResult}
          onCheckedChange={(checked) => {
            onShowHiddenFilesChange(checked);
          }}
        >
          <Eye />
          Hidden files
        </DropdownMenuCheckboxItem>
      </DropdownMenuGroup>
    </>
  );

  return (
    <GridToolbar
      oneLine
      // In a folder Hidden files folds first, at 56rem; at the root only the action folds, at 24rem.
      overflowBelow={isAtRoot ? "sm" : "4xl"}
      search={
        <GridSearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search this folder"
          label="Search this folder"
          disabled={isJobResult}
          disabledReason={reason}
        />
      }
      filters={
        <WithReason label="Filters" reason={reason} reasonId={filtersReasonId}>
          <WorkspaceFilters
            typeFilter={typeFilter}
            onTypeFilterChange={onTypeFilterChange}
            typeCounts={typeCounts}
            disabled={isJobResult}
            describedBy={reason ? filtersReasonId : undefined}
          />
        </WithReason>
      }
      extras={
        isAtRoot ? undefined : (
          <GridToolbarFoldable>
            <WithReason label="Hidden files" reason={reason} reasonId={hiddenReasonId}>
              <div className="flex items-center gap-2">
                <Switch
                  id={hiddenSwitchId}
                  size="sm"
                  checked={showHiddenFiles}
                  disabled={isJobResult}
                  aria-describedby={reason ? hiddenReasonId : undefined}
                  onCheckedChange={(checked) => {
                    onShowHiddenFilesChange(checked);
                  }}
                />
                <Label
                  htmlFor={hiddenSwitchId}
                  variant="option"
                  leading="normal"
                  className="cursor-pointer"
                >
                  {/* The inner span sets the icon gap (the label's own gap is wider). */}
                  <span className="flex items-center gap-1">
                    <Eye className="size-3.5" />
                    Hidden files
                  </span>
                </Label>
              </div>
            </WithReason>
          </GridToolbarFoldable>
        )
      }
      pills={
        <WorkspaceTypePill
          typeFilter={typeFilter}
          onTypeFilterChange={onTypeFilterChange}
          typeCounts={typeCounts}
        />
      }
      end={
        <>
          <LazyColumnsMenu
            columns={columnControls.columns}
            setColumns={columnControls.setColumns}
            resetColumns={columnControls.resetColumns}
          />
          <GridToolbarFoldable below="sm" name="folder-actions">
            {folderActions}
          </GridToolbarFoldable>
          <GridToolbarOverflowMenu
            label="More actions"
            // A job's output folder always shows hidden files, its switch disabled: not a filter.
            activeCount={!isAtRoot && !isJobResult && showHiddenFiles ? 1 : 0}
            onIntent={preloadMenuDialogs}
            busy={menuBusy}
          >
            {menuItems}
          </GridToolbarOverflowMenu>
        </>
      }
    />
  );
}
