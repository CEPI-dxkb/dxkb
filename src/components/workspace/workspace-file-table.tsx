"use client";

import {
  forwardRef,
  type ReactNode,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type {
  WorkspaceOpenSource,
  WorkspaceSortConfig,
  WorkspaceViewMode,
} from "@/types/workspace-browser";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  parsePathSegments,
  publicWorkspacesLabel,
  workspaceItemDestination,
  workspaceParentDestination,
  workspaceRootDestination,
} from "@/lib/services/workspace/path-utils";
import { normalizePath } from "@/lib/workspace/table-selection";
import { isFolderType } from "@/lib/services/workspace/utils";
import { gridKeyHint } from "@/lib/grid/key-hint";
import { pageCheckState } from "@/lib/grid/selection";
import { useTableKeyboardNavigation } from "@/hooks/use-table-keyboard-navigation";
import { Button } from "@/components/ui/button";
import { GridSelectCheckbox } from "@/components/shared/grid/grid-select-checkbox";
import { useStableRowHandlers } from "@/components/shared/grid/use-stable-row-handlers";
import {
  useWorkspaceColumns,
  workspaceColumnOptions,
  workspaceLayoutKey,
  workspaceSelectColumnId,
} from "./workspace-table-columns";
import {
  LeadingRow,
  ParentRow,
  DataRow,
  StateRow,
  type DataRowHandlers,
  type SelectionModifiers,
} from "./workspace-table-rows";
import {
  FileTable,
  FileTableSpacer,
  type FileTableHandle,
  useFileTableBody,
  useFileTableWindow,
} from "@/components/shared/file-table";

const defaultColumnOrder = workspaceColumnOptions.map((column) => column.id);

/** The table's one body row while its read failed; the message is the card Alert's alone. */
export const workspaceTableErrorMessage = "Folder could not be loaded.";

interface WorkspaceDataTableProps {
  items: WorkspaceItem[];
  isLoading: boolean;
  path: string;
  sort: WorkspaceSortConfig;
  onSortChange: (sort: WorkspaceSortConfig) => void;
  viewMode?: WorkspaceViewMode;
  memberCountByPath?: Record<string, number>;
  username?: string;
  sharedRootUsername?: string;
  /**
   * A job result's dot folder (`Experiments/.assembly`), where its items live: the folders inside
   * link into it rather than into `path`.
   */
  basePath?: string;
  favoritePaths?: string[];
  selectedPaths?: string[];
  onSelect?: (item: WorkspaceItem, modifiers?: SelectionModifiers) => void;
  /**
   * Opens an item: a double-click or a click on its name link (`"pointer"`), or Enter on the
   * cursor row (`"keyboard"`). A folder or a job result navigates (in a transition, so the table
   * shows it is busy); the owner decides what any other item does (an Enter-opened preview moves
   * focus to the details panel's heading).
   */
  onItemDoubleClick?: (item: WorkspaceItem, source: WorkspaceOpenSource) => void;
  onClearSelection?: () => void;
  /** Selects every item (the header checkbox, Ctrl/⌘+A). */
  onSelectAll?: () => void;
  /** The read failed: with no items, the one body row says so (the card's Alert has the message). */
  loadFailed?: boolean;
  /** Set while a search or the Type filter hides items: an empty table offers to clear them. */
  onClearFilters?: () => void;
  /** Set when the folder takes uploads: an empty folder offers Upload. */
  onUpload?: () => void;
  /** No frame of its own, for a table inside a card (`GridCard`). */
  bare?: boolean;
  /**
   * When the listing was fetched (the directory query's `dataUpdatedAt`): the Created column reads
   * relative to it ("3 hours ago"). Unset, it shows full dates.
   */
  listedAt?: number;
  /**
   * The signed-in user's workspace username (`workspaceUsername()`): the Owner column reads "me"
   * for the items it owns.
   */
  currentOwnerId?: string;
}

export type WorkspaceDataTableHandle = FileTableHandle;

interface SpecialRowState {
  isFocused: boolean;
  onOpen: () => void;
  onFocusRow: () => void;
}

interface WorkspaceTableBodyProps extends DataRowHandlers {
  leading: (SpecialRowState & { label: string }) | null;
  parent: (SpecialRowState & { label: string }) | null;
  useSelectionMode: boolean;
  selectedPathSet: Set<string>;
  cursorPath: string | null;
  /** The first body row's `aria-rowindex` (plan §8.1); unset, rows carry none. */
  firstRowIndex: number | undefined;
  /** The column definitions, which the rows compare (see `DataRow`). */
  columns: unknown;
  /** What the one body row says while no data rows are drawn. */
  emptyState: ReactNode;
}

function WorkspaceTableBody({
  leading,
  parent,
  useSelectionMode,
  selectedPathSet,
  cursorPath,
  firstRowIndex,
  columns,
  emptyState,
  onRowClick,
  onCheck,
  onOpen,
  onNavigate,
}: WorkspaceTableBodyProps) {
  const { rows, columnOrder, colSpan } = useFileTableBody<WorkspaceItem>();
  const { virtualRows } = useFileTableWindow();
  const handlers = useStableRowHandlers({
    onRowClick,
    onCheck,
    onOpen,
    onNavigate,
  });
  const leadingRowCount = (leading ? 1 : 0) + (parent ? 1 : 0);
  const dataRowIndex = (index: number) =>
    firstRowIndex === undefined
      ? undefined
      : firstRowIndex + leadingRowCount + index;

  return (
    <>
      {leading && (
        <LeadingRow
          useSelectionMode={useSelectionMode}
          isFocused={leading.isFocused}
          onOpen={leading.onOpen}
          onFocusRow={leading.onFocusRow}
          label={leading.label}
          columnOrder={columnOrder}
          ariaRowIndex={firstRowIndex}
        />
      )}
      {parent && (
        <ParentRow
          useSelectionMode={useSelectionMode}
          isFocused={parent.isFocused}
          onOpen={parent.onOpen}
          onFocusRow={parent.onFocusRow}
          label={parent.label}
          columnOrder={columnOrder}
          ariaRowIndex={
            firstRowIndex === undefined
              ? undefined
              : firstRowIndex + (leading ? 1 : 0)
          }
        />
      )}
      {rows.length === 0 ? (
        <StateRow colSpan={colSpan}>{emptyState}</StateRow>
      ) : (
        <>
          <FileTableSpacer edge="top" />
          {virtualRows.map((virtualRow) => {
            const row = rows[virtualRow.index];
            const path = normalizePath(row.original.path);
            return (
              <DataRow
                key={row.id}
                row={row}
                index={virtualRow.index}
                ariaRowIndex={dataRowIndex(virtualRow.index)}
                columnOrder={columnOrder}
                columns={columns}
                useSelectionMode={useSelectionMode}
                isSelected={selectedPathSet.has(path)}
                isActive={useSelectionMode && path === cursorPath}
                handlers={handlers}
              />
            );
          })}
          <FileTableSpacer edge="bottom" />
        </>
      )}
    </>
  );
}

export const WorkspaceDataTable = forwardRef<
  WorkspaceDataTableHandle,
  WorkspaceDataTableProps
>(function WorkspaceDataTable(
  {
    items,
    isLoading,
    path,
    sort,
    onSortChange,
    viewMode = "home",
    memberCountByPath,
    username = "",
    sharedRootUsername,
    basePath,
    favoritePaths,
    selectedPaths = [],
    onSelect,
    onItemDoubleClick,
    onClearSelection,
    onSelectAll,
    loadFailed = false,
    onClearFilters,
    onUpload,
    bare,
    listedAt,
    currentOwnerId,
  },
  ref,
) {
  const useSelectionMode = onSelect != null;
  if (useSelectionMode && onItemDoubleClick == null) {
    throw new Error(
      "WorkspaceDataTable selection mode requires onItemDoubleClick so folders remain navigable",
    );
  }
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const dataTableRef = useRef<FileTableHandle>(null);
  const keyHintId = useId();
  // The keyboard cursor (its marker, and where the arrows move from), apart from the selection:
  // Ctrl/⌘+↑/↓ move it alone. A normalized path; null while it is on a special row or nowhere.
  const [cursorPath, setCursorPath] = useState<string | null>(null);
  const isAtRoot = !path || path === "" || path === "/";

  useImperativeHandle(ref, () => ({
    focus: () => dataTableRef.current?.focus(),
    scrollToRow: (index) => dataTableRef.current?.scrollToRow(index),
  }));

  const pathSegments = parsePathSegments(path);
  const selectedPathSet = new Set(selectedPaths.map(normalizePath));
  const navigation = {
    mode: viewMode,
    path,
    username,
    sharedRootUsername,
    basePath,
  };

  const handleNavigate = (item: WorkspaceItem) => {
    if (!isFolderType(item.type)) return;
    const destination = workspaceItemDestination(navigation, item);
    startTransition(() => {
      router.push(destination);
    });
  };

  const handleParentOpen = () => {
    const destination = workspaceParentDestination(navigation);
    startTransition(() => {
      router.push(destination);
    });
  };

  const showLeadingRow = viewMode === "home" && isAtRoot;
  const handleLeadingOpen = () => {
    const destination = workspaceRootDestination(username);
    startTransition(() => {
      router.push(destination);
    });
  };

  const showParentRow =
    viewMode === "shared" || viewMode === "public"
      ? pathSegments.length >= 1
      : !isAtRoot;
  const parentRowLabel =
    viewMode === "public"
      ? pathSegments.length <= 2
        ? `Back to ${publicWorkspacesLabel}`
        : "Parent folder"
      : viewMode === "shared"
        ? pathSegments.length <= 2
          ? "Back to my workspaces"
          : "Parent folder"
        : "Parent folder";
  const leadingOffset = showLeadingRow ? 1 : 0;
  const parentOffset = showParentRow ? 1 : 0;
  const leadingRowCount = leadingOffset + parentOffset;

  const cursorIndex =
    cursorPath === null
      ? -1
      : items.findIndex((item) => normalizePath(item.path) === cursorPath);

  /** A folder or a job result navigates in a transition; the owner decides the rest. */
  const openItem = (item: WorkspaceItem, source: WorkspaceOpenSource) => {
    if (!onItemDoubleClick) return;
    if (isFolderType(item.type)) {
      startTransition(() => {
        onItemDoubleClick(item, source);
      });
      return;
    }
    onItemDoubleClick(item, source);
  };

  const select = (item: WorkspaceItem, modifiers: SelectionModifiers) => {
    setCursorPath(normalizePath(item.path));
    onSelect?.(item, modifiers);
  };

  const { focusedSpecialRow, handleKeyDown, setFocusedSpecialRow } =
    useTableKeyboardNavigation<WorkspaceItem>({
      items,
      cursorIndex,
      onSelect: (item) => {
        select(item, { ctrlOrMeta: false, shift: false });
      },
      // Workspace's own rule (`computeNextSelection`): Shift picks the range from the anchor.
      onExtend: (item) => {
        select(item, {
          ctrlOrMeta: false,
          shift: true,
          fallbackAnchorPath: cursorPath,
        });
      },
      setCursorIndex: (index) => {
        const item = index >= 0 ? items.at(index) : undefined;
        setCursorPath(item ? normalizePath(item.path) : null);
      },
      onToggle: (item) => {
        onSelect?.(item, { ctrlOrMeta: true, shift: false });
      },
      onSelectAll,
      onClearSelection,
      onEnter: (item) => {
        openItem(item, "keyboard");
      },
      enabled: useSelectionMode,
      leadingOffset,
      parentOffset,
      onLeadingEnter: handleLeadingOpen,
      onParentEnter: handleParentOpen,
      // The table scrolls the cursor into view after the arrows only; -1 (Home onto a special
      // row) scrolls to the top.
      onEdge: (index) => {
        dataTableRef.current?.scrollToRow(index);
      },
    });

  /**
   * A click on a special row in selection mode: the cursor moves there, off the items. As with
   * the arrows, the selection stays, since a special row never holds it.
   */
  const focusSpecialRow = (row: "leading" | "parent") => {
    setFocusedSpecialRow(row);
    setCursorPath(null);
  };

  const handleRowClick = (
    item: WorkspaceItem,
    modifiers: SelectionModifiers,
  ) => {
    setFocusedSpecialRow(null);
    select(item, modifiers);
  };

  // A checkbox toggles its item; with Shift it picks the range from the anchor and replaces the
  // selection with it, as a Shift+click on a row does (`computeNextSelection`). Jobs' Shift on a
  // checkbox adds the range to the selection instead (its `handleCheck`, as DataTable's do): the
  // two grids differ here on purpose.
  const handleCheck = (item: WorkspaceItem, shiftKey: boolean) => {
    setFocusedSpecialRow(null);
    select(
      item,
      shiftKey
        ? { ctrlOrMeta: false, shift: true }
        : { ctrlOrMeta: true, shift: false },
    );
  };

  // The select column shows in selection mode, and in the skeleton that stands in for it.
  const withSelectColumn = useSelectionMode || isLoading;
  const { columns, handleSort } = useWorkspaceColumns({
    sort,
    onSortChange,
    memberCountByPath,
    favoritePaths,
    withSelectColumn,
    navigation,
    listedAt,
    currentOwnerId,
  });

  const itemPaths = items.map((item) => normalizePath(item.path));
  const checkState = pageCheckState(itemPaths, selectedPathSet);
  const headerCheckbox = (
    <GridSelectCheckbox
      label={
        checkState === "all"
          ? "Deselect all items in this folder"
          : "Select all items in this folder"
      }
      checked={checkState === "all"}
      indeterminate={checkState === "some"}
      disabled={!useSelectionMode || items.length === 0}
      reveal="header"
      onToggle={() => {
        if (checkState === "all") onClearSelection?.();
        else onSelectAll?.();
      }}
    />
  );

  // Plan §8.1: the header, the special rows and the items, while items are drawn.
  const indexesRows = useSelectionMode && !isLoading && items.length > 0;
  const ariaRowCount = indexesRows
    ? 1 + leadingRowCount + items.length
    : undefined;

  const emptyState = loadFailed ? (
    <span className="text-destructive">{workspaceTableErrorMessage}</span>
  ) : onClearFilters ? (
    <>
      <span className="text-muted-foreground">No items match</span>
      <Button variant="link" size="text" onClick={onClearFilters}>
        Clear filters
      </Button>
    </>
  ) : (
    <>
      <span className="text-muted-foreground">This folder is empty</span>
      {/* Not "Upload" alone: the toolbar's Upload button keeps that name to itself. */}
      {onUpload && (
        <Button variant="link" size="text" onClick={onUpload}>
          Upload a file
        </Button>
      )}
    </>
  );

  return (
    // `group/files` and `data-any-selected`: while anything is selected every row's checkbox
    // shows (`GridSelectCheckbox reveal`), and hovering the table shows the header's.
    <div
      aria-busy={isPending || undefined}
      data-pending={isPending ? "" : undefined}
      data-any-selected={selectedPaths.length > 0 ? "" : undefined}
      className="group/files h-full min-h-0 data-pending:opacity-60 motion-safe:transition-opacity"
    >
      <FileTable<WorkspaceItem>
        ref={dataTableRef}
        data={items}
        columns={columns}
        defaultColumnOrder={defaultColumnOrder}
        layoutKey={workspaceLayoutKey}
        isLoading={isLoading}
        getRowId={(row) => row.id}
        sort={{ field: sort.field, direction: sort.direction }}
        onSort={handleSort}
        dndId="workspace-table-dnd"
        onKeyDown={handleKeyDown}
        leadingRowCount={leadingRowCount}
        cursorIndex={useSelectionMode ? cursorIndex : undefined}
        selectColumn={
          withSelectColumn
            ? { id: workspaceSelectColumnId, header: headerCheckbox }
            : undefined
        }
        bare={bare}
        // Hairline 36 px rows whatever the density preference (plan §3, Task 5.2b).
        look="files"
        ariaLabel="Workspace items"
        tabIndex={useSelectionMode ? 0 : undefined}
        ariaDescribedBy={useSelectionMode ? keyHintId : undefined}
        ariaRowCount={ariaRowCount}
      >
        <WorkspaceTableBody
          leading={
            showLeadingRow
              ? {
                  label: "View All Workspaces",
                  isFocused: focusedSpecialRow === "leading",
                  onOpen: handleLeadingOpen,
                  onFocusRow: () => {
                    focusSpecialRow("leading");
                  },
                }
              : null
          }
          parent={
            showParentRow
              ? {
                  label: parentRowLabel,
                  isFocused: focusedSpecialRow === "parent",
                  onOpen: handleParentOpen,
                  onFocusRow: () => {
                    focusSpecialRow("parent");
                  },
                }
              : null
          }
          useSelectionMode={useSelectionMode}
          selectedPathSet={selectedPathSet}
          cursorPath={cursorPath}
          firstRowIndex={indexesRows ? 2 : undefined}
          columns={columns}
          emptyState={emptyState}
          onRowClick={handleRowClick}
          onCheck={handleCheck}
          onOpen={(item) => {
            openItem(item, "pointer");
          }}
          onNavigate={handleNavigate}
        />
      </FileTable>
      {useSelectionMode && (
        <span id={keyHintId} className="sr-only">
          {gridKeyHint}
        </span>
      )}
    </div>
  );
});
