"use client";

import type { KeyboardEvent, RefObject } from "react";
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
import { WorkspaceItemIcon } from "./workspace-item-icon";
import type { WorkspaceTableLoadError } from "./workspace-file-table";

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

function MiniBrowserErrorRow({
  loadError,
}: {
  loadError: WorkspaceTableLoadError;
}) {
  return (
    <TableRow>
      <TableCell className="px-4 py-6" colSpan={4}>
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
  return (
    <div
      ref={containerRef}
      role="region"
      tabIndex={0}
      aria-label="Workspace destination browser"
      className="scrollbar-themed flex h-full min-h-0 min-w-0 flex-col overflow-auto rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onKeyDown={onKeyDown}
      onPointerDownCapture={() => containerRef.current?.focus()}
    >
      <Table className="min-w-lg" disableScrollWrapper>
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-48 pl-3">Name</TableHead>
            <TableHead className="hidden pl-3 sm:table-cell">Size</TableHead>
            <TableHead className="hidden pl-3 md:table-cell">Owner</TableHead>
            <TableHead className="hidden pl-3 lg:table-cell">Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {showParentRow && (
            <TableRow
              data-row-key="parent"
              className="cursor-pointer"
              data-state={focusedRow === "parent" ? "selected" : undefined}
              onClick={onParentClick}
            >
              <TableCell className="pl-3" colSpan={4}>
                <div className="flex items-center gap-2">
                  <FolderUp className="size-4 shrink-0 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">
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
              <TableRow key={index}>
                <TableCell className="pl-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="size-4" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                </TableCell>
                <TableCell className="hidden pl-3 sm:table-cell">
                  <Skeleton className="h-4 w-12" />
                </TableCell>
                <TableCell className="hidden pl-3 md:table-cell">
                  <Skeleton className="h-4 w-20" />
                </TableCell>
                <TableCell className="hidden pl-3 lg:table-cell">
                  <Skeleton className="h-4 w-24" />
                </TableCell>
              </TableRow>
            ))
          ) : (
            items.map((item) => {
              const isSelected =
                selectedPath != null &&
                normalizePath(item.path) === normalizePath(selectedPath);
              return (
                <TableRow
                  key={item.id}
                  data-row-key={normalizePath(item.path)}
                  className="cursor-pointer"
                  data-state={
                    isFolderType(item.type) &&
                    isSelected &&
                    focusedRow !== "parent"
                      ? "selected"
                      : undefined
                  }
                  onClick={() => {
                    onFolderClick(item);
                  }}
                  onDoubleClick={() => {
                    onFolderDoubleClick(item);
                  }}
                >
                  <TableCell className="pl-3">
                    <div className="flex items-center gap-2">
                      <WorkspaceItemIcon type={item.type} />
                      <span className="truncate text-sm">{item.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden pl-3 sm:table-cell">
                    {isFolderType(item.type) ? "—" : formatFileSize(item.size)}
                  </TableCell>
                  <TableCell className="hidden pl-3 md:table-cell">
                    {formatOwner(item.ownerId ?? "")}
                  </TableCell>
                  <TableCell className="hidden pl-3 lg:table-cell">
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
