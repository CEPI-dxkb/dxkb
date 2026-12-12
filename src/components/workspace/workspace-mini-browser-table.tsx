"use client";

import type { CSSProperties, KeyboardEvent, RefObject } from "react";
import { FolderUp } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  formatDate,
  formatFileSize,
  formatOwner,
} from "@/lib/services/workspace/helpers";
import { isFolderType } from "@/lib/services/workspace/utils";
import { gridRowHeightPx } from "@/lib/grid/density";
import { gridRowAttributes } from "@/lib/grid/row-attributes";
import { WorkspaceItemIcon } from "./workspace-item-icon";

/** A failed folder read, as the mini browser's error row shows it. */
export interface WorkspaceTableLoadError {
  title: string;
  message: string;
  retrying: boolean;
  onRetry: () => void;
}

interface WorkspaceMiniBrowserTableProps {
  containerRef: RefObject<HTMLDivElement | null>;
  items: WorkspaceItem[];
  isLoading: boolean;
  loadError: WorkspaceTableLoadError | null;
  selectedPath: string | null;
  focusedRow: string | null;
  showParentRow: boolean;
  parentRowLabel: string;
  normalizePath: (path: string | null | undefined) => string;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onParentClick: () => void;
  onFolderClick: (item: WorkspaceItem) => void;
  onFolderDoubleClick: (item: WorkspaceItem) => void;
}

/** Row height (26px, the compact grid) and padding of a mini browser cell. */
const cellClass = "h-(--grid-row-h) px-3 py-0";

function MiniBrowserErrorRow({
  loadError,
}: {
  loadError: WorkspaceTableLoadError;
}) {
  return (
    <TableRow variant="grid">
      <TableCell variant="grid" className="px-4 py-6" colSpan={4}>
        <div className="whitespace-normal">
          <Alert variant="destructive">
            <AlertTitle>{loadError.title}</AlertTitle>
            <AlertDescription>
              <p>{loadError.message}</p>
              <QueryRetryButton
                retrying={loadError.retrying}
                onRetry={loadError.onRetry}
              />
            </AlertDescription>
          </Alert>
        </div>
      </TableCell>
    </TableRow>
  );
}

export function WorkspaceMiniBrowserTable({
  containerRef,
  items,
  isLoading,
  loadError,
  selectedPath,
  focusedRow,
  showParentRow,
  parentRowLabel,
  normalizePath,
  onKeyDown,
  onParentClick,
  onFolderClick,
  onFolderDoubleClick,
}: WorkspaceMiniBrowserTableProps) {
  const parityOffset = showParentRow ? 1 : 0;
  return (
    <div
      ref={containerRef}
      role="region"
      tabIndex={0}
      aria-label="Workspace destination browser"
      className="scrollbar-themed flex h-full min-h-0 min-w-0 flex-col overflow-auto rounded-md border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ "--grid-row-h": `${String(gridRowHeightPx.compact)}px` } as CSSProperties}
      onKeyDown={onKeyDown}
      onPointerDownCapture={() => containerRef.current?.focus()}
    >
      <Table className="min-w-lg" disableScrollWrapper>
        <TableHeader>
          <TableRow>
            <TableHead variant="divider-strong-muted" className="h-7 min-w-48 pl-3">Name</TableHead>
            <TableHead variant="divider-strong-muted" className="hidden h-7 pl-3 sm:table-cell">Size</TableHead>
            <TableHead variant="divider-strong-muted" className="hidden h-7 pl-3 md:table-cell">Owner</TableHead>
            <TableHead variant="divider-strong-muted" className="hidden h-7 pl-3 lg:table-cell">Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {showParentRow && (
            <TableRow
              variant="grid"
              data-row-key="parent"
              className="cursor-pointer"
              {...gridRowAttributes({
                index: 0,
                selected: focusedRow === "parent",
                active: focusedRow === "parent",
              })}
              onClick={onParentClick}
            >
              <TableCell
                variant="sticky-select"
                className={`relative ${cellClass}`}
                colSpan={4}
              >
                <div className="flex items-center gap-2">
                  <FolderUp className="size-4 shrink-0 text-grid-muted-foreground" />
                  <span className="text-sm text-grid-muted-foreground">
                    {parentRowLabel}
                  </span>
                </div>
              </TableCell>
            </TableRow>
          )}
          {loadError ? (
            <MiniBrowserErrorRow loadError={loadError} />
          ) : isLoading ? (
            Array.from({ length: 5 }).map((_, index) => (
              <TableRow
                key={index}
                variant="grid"
                {...gridRowAttributes({
                  index: index + parityOffset,
                  selected: false,
                  active: false,
                })}
              >
                <TableCell variant="grid" className={cellClass}>
                  <div className="flex items-center gap-2">
                    <Skeleton className="size-4" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </TableCell>
                <TableCell
                  variant="grid"
                  className={`hidden sm:table-cell ${cellClass}`}
                >
                  <Skeleton className="h-4 w-12" />
                </TableCell>
                <TableCell
                  variant="grid"
                  className={`hidden md:table-cell ${cellClass}`}
                >
                  <Skeleton className="h-4 w-20" />
                </TableCell>
                <TableCell
                  variant="grid"
                  className={`hidden lg:table-cell ${cellClass}`}
                >
                  <Skeleton className="h-4 w-24" />
                </TableCell>
              </TableRow>
            ))
          ) : (
            items.map((item, itemIndex) => {
              const isSelected =
                selectedPath != null &&
                normalizePath(item.path) === normalizePath(selectedPath);
              const isMarked =
                isFolderType(item.type) &&
                isSelected &&
                focusedRow !== "parent";
              return (
                <TableRow
                  key={item.id}
                  variant="grid"
                  data-row-key={normalizePath(item.path)}
                  className="cursor-pointer"
                  {...gridRowAttributes({
                    index: itemIndex + parityOffset,
                    selected: isMarked,
                    active: isMarked,
                  })}
                  onClick={() => {
                    onFolderClick(item);
                  }}
                  onDoubleClick={() => {
                    onFolderDoubleClick(item);
                  }}
                >
                  <TableCell
                    variant="sticky-select"
                    className={`relative ${cellClass}`}
                  >
                    <div className="flex items-center gap-2">
                      <WorkspaceItemIcon type={item.type} />
                      <span className="truncate text-sm">{item.name}</span>
                    </div>
                  </TableCell>
                  <TableCell
                    variant="grid"
                    className={`hidden sm:table-cell ${cellClass}`}
                  >
                    {isFolderType(item.type) ? "—" : formatFileSize(item.size)}
                  </TableCell>
                  <TableCell
                    variant="grid"
                    className={`hidden md:table-cell ${cellClass}`}
                  >
                    {formatOwner(item.ownerId ?? "")}
                  </TableCell>
                  <TableCell
                    variant="grid"
                    className={`hidden lg:table-cell ${cellClass}`}
                  >
                    {formatDate(item.createdAt ?? "")}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
