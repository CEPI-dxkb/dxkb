"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import {
  columnVisibilityFeature,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";

import { RetryAlert } from "@/components/errors/retry-alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import {
  csvPreviewMaxBytes,
  useWorkspaceCsvPreview,
  type CsvRow,
} from "@/hooks/services/workspace/use-workspace-csv-preview";
import { formatFileSize } from "@/lib/services/workspace/helpers";
import { triggerDownload } from "@/lib/utils";
import { getProxyUrl, previewMaxBytes } from "../file-viewer-registry";
import { CodeMirrorViewer } from "./codemirror-viewer";

interface CsvViewerProps {
  filePath: string;
  fileName: string;
  objectId: string;
  fileSize?: number;
}

export function CsvViewer({
  filePath,
  fileName,
  objectId,
  fileSize,
}: CsvViewerProps) {
  if (fileSize && fileSize > previewMaxBytes) {
    return (
      <CodeMirrorViewer
        filePath={filePath}
        fileName={fileName}
        objectId={objectId}
        fileSize={fileSize}
      />
    );
  }

  return (
    <InteractiveCsvViewer
      filePath={filePath}
      fileName={fileName}
      objectId={objectId}
      fileSize={fileSize}
    />
  );
}

const rowHeight = 33;

const csvTableFeatures = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    text: sortFn_text,
    alphanumeric: sortFn_alphanumeric,
  },
});

type CsvTableFeatures = typeof csvTableFeatures;

const noCsvRecords: CsvRow[] = [];
const noCsvColumnNames: string[] = [];

function InteractiveCsvViewer({
  filePath,
  fileName,
  objectId,
  fileSize,
}: {
  filePath: string;
  fileName: string;
  objectId: string;
  fileSize?: number;
}) {
  "use no memo";
  const preview = useWorkspaceCsvPreview(filePath, fileName, objectId);
  const loadRetry = useRetryKeepingError(preview, `${filePath}\n${objectId}`);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const records = preview.data?.records ?? noCsvRecords;
  const columnNames = preview.data?.columnNames ?? noCsvColumnNames;
  const truncated = preview.data?.truncated ?? false;
  const columns = useMemo(
    () =>
      columnNames.map(
        (column): ColumnDef<CsvTableFeatures, CsvRow> => ({
          accessorFn: (row) => row[column] ?? "",
          id: column,
          header: column,
          cell: (info) => info.getValue(),
          sortFn: "auto",
        }),
      ),
    [columnNames],
  );

  const table = useTable({
    features: csvTableFeatures,
    data: records,
    columns,
  });

  const { rows } = table.getRowModel();

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => rowHeight,
    overscan: 20,
  });

  if (loadRetry.error) {
    return (
      <div className="size-full p-3">
        <RetryAlert
          title="Could not load this file"
          error={loadRetry.error}
          fallback="Unknown error"
          retrying={loadRetry.retrying}
          onRetry={loadRetry.retry}
        />
      </div>
    );
  }

  if (preview.isPending) {
    return (
      <div className="flex size-full items-center justify-center gap-2 text-muted-foreground">
        Loading... <Spinner />
      </div>
    );
  }

  if (records.length === 0 && !truncated) {
    return (
      <div className="flex size-full items-center justify-center text-muted-foreground">
        No data found
      </div>
    );
  }

  return (
    <div className="flex size-full flex-col">
      {truncated && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b bg-primary/90 px-3 py-1.5 text-xs font-medium text-primary-foreground"
        >
          <span>
            Preview truncated to {formatFileSize(csvPreviewMaxBytes)} of{" "}
            {fileSize ? formatFileSize(fileSize) : "full file"}.
          </span>
          <Button
            variant="banner"
            size="banner"
            onClick={() => {
              triggerDownload(getProxyUrl(filePath));
            }}
          >
            Download full file
          </Button>
        </div>
      )}
      {records.length === 0 ? (
        <div className="flex size-full items-center justify-center p-4 text-center text-sm text-muted-foreground">
          No complete rows fit within the {formatFileSize(csvPreviewMaxBytes)}{" "}
          preview limit. Download the full file to view its contents.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
            {records.length} rows · {columnNames.length} columns
          </div>
          <div ref={scrollContainerRef} className="size-full overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        aria-sort={
                          header.column.getIsSorted() === "asc"
                            ? "ascending"
                            : header.column.getIsSorted() === "desc"
                              ? "descending"
                              : "none"
                        }
                        className="border-b border-border p-0 text-left font-medium"
                      >
                        <button
                          type="button"
                          aria-label={`Sort by ${header.column.id}`}
                          className="w-full cursor-pointer px-3 py-2 text-left select-none"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <table.FlexRender header={header} />
                          {header.column.getIsSorted() === "asc"
                            ? " ↑"
                            : header.column.getIsSorted() === "desc"
                              ? " ↓"
                              : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {virtualizer.getVirtualItems().length > 0 && (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="h-(--spacer-height) border-none p-0"
                      style={
                        {
                          "--spacer-height": `${String(virtualizer.getVirtualItems()[0]?.start ?? 0)}px`,
                        } as CSSProperties
                      }
                    />
                  </tr>
                )}
                {virtualizer.getVirtualItems().map((virtualRow) => {
                  const row = rows.at(virtualRow.index);
                  if (!row) return null;
                  return (
                    <tr
                      key={row.id}
                      data-index={virtualRow.index}
                      ref={virtualizer.measureElement}
                      className="border-b border-border/50 hover:bg-muted/30"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="px-3 py-1.5 whitespace-nowrap"
                        >
                          <table.FlexRender cell={cell} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {virtualizer.getVirtualItems().length > 0 && (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="h-(--spacer-height) border-none p-0"
                      style={
                        {
                          "--spacer-height": `${String(
                            virtualizer.getTotalSize() -
                              (virtualizer.getVirtualItems().at(-1)?.end ?? 0),
                          )}px`,
                        } as CSSProperties
                      }
                    />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
