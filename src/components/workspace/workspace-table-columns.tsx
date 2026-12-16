"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Globe, Users } from "lucide-react";
import type { FolderIconVariant } from "./workspace-item-icon";
import { WorkspaceTypeChip } from "./workspace-type-chip";
import type { SortField, WorkspaceSortConfig } from "@/types/workspace-browser";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type {
  FileTableColumn,
  FileTableFeatures,
} from "@/components/shared/file-table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  formatFileSize,
  formatDate,
  formatOwner,
  ownerAvatarTone,
  ownerDisplayName,
} from "@/lib/services/workspace/helpers";
import { workspaceTypeName } from "@/lib/services/workspace/type-names";
import { isFolderType } from "@/lib/services/workspace/utils";
import { formatInteger } from "@/lib/number-format";
import { formatRelativeDate } from "@/lib/relative-date";
import {
  workspaceItemDestination,
  type WorkspaceNavigationInput,
} from "@/lib/services/workspace/path-utils";

export const columnClassMap: Record<string, string> = {
  name: "",
  size: "",
  ownerId: "hidden md:table-cell",
  createdAt: "hidden sm:table-cell",
  members: "",
  type: "hidden lg:table-cell",
};

/** The key the table's layout (order, widths, hidden columns) is saved under. */
export const workspaceLayoutKey = "workspace";

/**
 * The row checkbox column: FileTable's `selectColumn`, drawn first and never moved, resized,
 * hidden or saved, so neither the default order nor the Columns menu lists it.
 */
export const workspaceSelectColumnId = "select";

/** The columns in their default order, as the Columns menu lists them. */
export const workspaceColumnOptions: FileTableColumn[] = [
  { id: "name", label: "Name" },
  { id: "size", label: "Size" },
  { id: "ownerId", label: "Owner" },
  { id: "createdAt", label: "Created" },
  { id: "members", label: "Sharing" },
  { id: "type", label: "Type" },
];

const emptyFavorites: string[] = [];

/**
 * The Owner cell: the owner's initial in a toned avatar, then their name, or "me" for the
 * signed-in user's own items; the full id in `title`. The avatar is decoration, so the cell
 * reads the name.
 */
function OwnerCell({
  ownerId,
  currentOwnerId,
}: {
  ownerId: string;
  currentOwnerId: string | undefined;
}) {
  if (!ownerId) {
    return <span className="block truncate text-grid-muted-foreground">—</span>;
  }
  const name = formatOwner(ownerId);
  return (
    <span className="flex min-w-0 items-center gap-2" title={ownerId}>
      <Avatar size="xs" aria-hidden>
        <AvatarFallback variant="tone" data-tone={ownerAvatarTone(ownerId)}>
          {name.charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span className="truncate">
        {ownerDisplayName(ownerId, currentOwnerId)}
      </span>
    </span>
  );
}

/**
 * The Sharing cell: a globe and "Public" for a public item, a people icon and the member count
 * when shared, nothing visible (a screen reader hears "Only me") for a private one, and a dash
 * while the count is unknown.
 */
function SharingCell({
  isPublic,
  count,
}: {
  isPublic: boolean;
  count: number | undefined;
}) {
  if (isPublic) {
    return (
      <span className="flex min-w-0 items-center gap-1 text-grid-muted-foreground">
        <Globe aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">Public</span>
      </span>
    );
  }
  if (count === undefined || count <= 0) {
    return <span className="block truncate text-grid-muted-foreground">—</span>;
  }
  if (count === 1) return <span className="sr-only">Only me</span>;
  return (
    <span
      className="flex min-w-0 items-center gap-1 text-grid-muted-foreground tabular-nums"
      title={`${formatInteger(count)} members`}
    >
      <Users aria-hidden className="size-3.5 shrink-0" />
      {formatInteger(count)}
      <span className="sr-only"> members</span>
    </span>
  );
}

/**
 * The Created cell: a relative date ("3 hours ago") against the listing's fetch time, with the
 * full date in `title`, or the full date while that time is unknown. A time the item does not
 * carry (or cannot be read) shows the raw date text and no `<time>`.
 */
function CreatedCell({
  item,
  listedAt,
}: {
  item: WorkspaceItem;
  listedAt: number | undefined;
}) {
  const fullDate = formatDate(item.createdAt ?? "");
  const timestamp = item.timestamp;
  if (timestamp === undefined || !Number.isFinite(timestamp)) {
    return (
      <span className="block truncate text-grid-muted-foreground">
        {fullDate}
      </span>
    );
  }
  return (
    <time
      dateTime={new Date(timestamp).toISOString()}
      title={fullDate}
      className="block truncate text-grid-muted-foreground"
    >
      {listedAt === undefined
        ? fullDate
        : formatRelativeDate(timestamp, listedAt)}
    </time>
  );
}

interface WorkspaceColumnsOptions {
  sort: WorkspaceSortConfig;
  onSortChange: (sort: WorkspaceSortConfig) => void;
  memberCountByPath: Record<string, number> | undefined;
  favoritePaths: string[] | undefined;
  /** Adds the row checkbox column (`workspaceSelectColumnId`) first. */
  withSelectColumn: boolean;
  /** The folder shown, which a folder or job-result name links into. */
  navigation: WorkspaceNavigationInput;
  /**
   * When the listing was fetched (the directory query's `dataUpdatedAt`): the Created column
   * reads relative to it, or shows full dates when unset. Never `Date.now()` during render.
   */
  listedAt: number | undefined;
  /**
   * The signed-in user's workspace username (`workspaceUsername()`, such as `alice@bvbrc`): the
   * Owner column reads "me" for the items it owns.
   */
  currentOwnerId: string | undefined;
}

export function useWorkspaceColumns({
  sort,
  onSortChange,
  memberCountByPath,
  favoritePaths = emptyFavorites,
  withSelectColumn,
  navigation,
  listedAt,
  currentOwnerId,
}: WorkspaceColumnsOptions) {
  const { mode, path, username, sharedRootUsername, basePath } = navigation;

  const handleSort = (field: string) => {
    const sortField = field as SortField;
    if (sort.field === sortField) {
      onSortChange({
        field: sortField,
        direction: sort.direction === "asc" ? "desc" : "asc",
      });
    } else {
      onSortChange({ field: sortField, direction: "asc" });
    }
  };

  // Explicit memo: this hook calls no other hook so the compiler skips it, and rebuilding
  // the columns remounts every cell (FlexRender), which swallows `dblclick` after a row
  // click.
  const columns = useMemo<ColumnDef<FileTableFeatures, WorkspaceItem>[]>(() => {
    const favoriteSet = new Set(favoritePaths);
    const folderShown = { mode, path, username, sharedRootUsername, basePath };
    const dataColumns: ColumnDef<FileTableFeatures, WorkspaceItem>[] = [
      {
        id: "name",
        accessorKey: "name",
        header: "Name",
        cell: ({ row }) => {
          const item = row.original;
          const isNavigable = isFolderType(item.type);
          let variant: FolderIconVariant = "default";
          if (isNavigable) {
            if (item.permissions?.global === "r") variant = "public";
            else if (favoriteSet.has(item.path)) variant = "favorite";
            else if ((memberCountByPath?.[item.path] ?? 0) > 1)
              variant = "shared";
          }
          return (
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <span data-icon-action className="shrink-0 cursor-pointer">
                <WorkspaceTypeChip type={item.type} variant={variant} />
              </span>
              {/* A folder or job-result name links into it: `DataRow` follows a plain click on
                  `data-name-link` through the router, and leaves a modified one to the browser.
                  Its focus ring is inset (the `-ml-0.5 px-0.5` keeps it off the text), since the
                  cell and this wrapper clip anything drawn outside the link. */}
              {isNavigable ? (
                <a
                  data-name-link
                  href={workspaceItemDestination(folderShown, item)}
                  className="-ml-0.5 min-w-0 truncate rounded-sm px-0.5 font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  title={item.name}
                >
                  {item.name}
                </a>
              ) : (
                <span
                  className="truncate font-medium text-foreground"
                  title={item.name}
                >
                  {item.name}
                </span>
              )}
            </div>
          );
        },
        meta: {
          className: columnClassMap.name,
          sortField: "name",
        },
        size: 220,
        enableResizing: true,
      },
      {
        id: "size",
        accessorKey: "size",
        header: "Size",
        cell: ({ getValue }) => (
          <span className="block truncate text-grid-muted-foreground tabular-nums">
            {formatFileSize(Number(getValue()) || 0)}
          </span>
        ),
        meta: {
          className: columnClassMap.size,
          sortField: "size",
        },
        size: 50,
        enableResizing: true,
      },
      {
        id: "ownerId",
        accessorKey: "ownerId",
        header: "Owner",
        cell: ({ getValue }) => (
          <OwnerCell
            ownerId={(getValue() as string | undefined) ?? ""}
            currentOwnerId={currentOwnerId}
          />
        ),
        meta: {
          className: columnClassMap.ownerId,
          sortField: "ownerId",
        },
        size: 70,
        enableResizing: true,
      },
      {
        id: "createdAt",
        accessorKey: "createdAt",
        header: "Created",
        cell: ({ row }) => (
          <CreatedCell item={row.original} listedAt={listedAt} />
        ),
        meta: {
          className: columnClassMap.createdAt,
          sortField: "createdAt",
        },
        size: 80,
        enableResizing: true,
      },
      {
        // Kept as `members` so saved layouts still match; it reads "Sharing".
        id: "members",
        header: "Sharing",
        cell: ({ row }) => (
          <SharingCell
            isPublic={row.original.permissions?.global === "r"}
            count={memberCountByPath?.[row.original.path]}
          />
        ),
        meta: { className: columnClassMap.members },
        size: 55,
        enableResizing: true,
      },
      {
        id: "type",
        accessorKey: "type",
        header: "Type",
        cell: ({ getValue }) => {
          const type = (getValue() as string | undefined) ?? "";
          return (
            <span
              className="block truncate text-grid-muted-foreground"
              title={type}
            >
              {workspaceTypeName(type)}
            </span>
          );
        },
        meta: {
          className: columnClassMap.type,
          sortField: "type",
        },
        size: 60,
        enableResizing: true,
      },
    ];
    if (!withSelectColumn) return dataColumns;
    return [
      {
        // The rows draw this column's cells (`DataRow`), so it draws none.
        id: workspaceSelectColumnId,
        header: "Select",
        cell: () => null,
        size: 40,
        enableResizing: false,
      },
      ...dataColumns,
    ];
  }, [
    favoritePaths,
    memberCountByPath,
    withSelectColumn,
    mode,
    path,
    username,
    sharedRootUsername,
    basePath,
    listedAt,
    currentOwnerId,
  ]);

  return { columns, handleSort };
}
