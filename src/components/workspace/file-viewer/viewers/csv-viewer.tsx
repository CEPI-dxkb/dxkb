"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { parse } from "csv-parse/sync";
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

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { QueryRetryButton } from "@/components/views/query-retry-button";
import { throwResponseError } from "@/lib/api/client";
import { formatFileSize } from "@/lib/services/workspace/helpers";
import {
  buildEncodedSegmentPath,
  parsePathSegments,
} from "@/lib/services/workspace/path-utils";
import { formatUserFacingErrorMessage, triggerDownload } from "@/lib/utils";
import { getProxyUrl, previewMaxBytes } from "../file-viewer-registry";
import { CodeMirrorViewer } from "./codemirror-viewer";
import { trimTruncatedCsvToCompleteRecords } from "./csv-preview-utils";

const csvPreviewMaxBytes = 5 * 1024 * 1024;

function getCsvPreviewUrl(filePath: string): string {
  const encoded = buildEncodedSegmentPath(parsePathSegments(filePath));
  return `/api/workspace/preview/${encoded}?maxBytes=${String(csvPreviewMaxBytes)}`;
}

interface CsvViewerProps {
  filePath: string;
  fileName: string;
  fileSize?: number;
}

export function CsvViewer({ filePath, fileName, fileSize }: CsvViewerProps) {
  if (fileSize && fileSize > previewMaxBytes) {
    return (
      <CodeMirrorViewer
        filePath={filePath}
        fileName={fileName}
        fileSize={fileSize}
      />
    );
  }

  return (
    <InteractiveCsvViewer
      filePath={filePath}
      fileName={fileName}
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
type CsvRow = Record<string, string>;

interface CsvData {
  records: CsvRow[];
  columnNames: string[];
  columns: ColumnDef<CsvTableFeatures, CsvRow>[];
  truncated: boolean;
}

const emptyCsvData: CsvData = {
  records: [],
  columnNames: [],
  columns: [],
  truncated: false,
};

async function readCsvResponse(
  response: Response,
): Promise<{ text: string; truncated: boolean }> {
  if (!response.ok) await throwResponseError(response);
  const truncated = response.headers.get("X-Truncated") === "true";
  const text = await response.text();
  return { text, truncated };
}

function InteractiveCsvViewer({
  filePath,
  fileName,
  fileSize,
}: {
  filePath: string;
  fileName: string;
  fileSize?: number;
}) {
  "use no memo";
  const [data, setData] = useState<CsvData>(emptyCsvData);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    setLoading(true);
    setError(null);
    setData(emptyCsvData);

    fetch(getCsvPreviewUrl(filePath), { signal: controller.signal })
      .then(readCsvResponse)
      .then(({ text, truncated }) => {
        if (cancelled) return;

        try {
          const delimiter = fileName.endsWith(".tsv") ? "\t" : ",";
          const csvText = truncated
            ? trimTruncatedCsvToCompleteRecords(text)
            : text;
          const records: Record<string, string>[] = parse(csvText, {
            delimiter,
            columns: true,
            skip_empty_lines: true,
            relax_column_count: true,
          });
          const columnNames = records[0] ? Object.keys(records[0]) : [];
          const columns = columnNames.map(
            (column): ColumnDef<CsvTableFeatures, CsvRow> => ({
              accessorFn: (row) => row[column] ?? "",
              id: column,
              header: column,
              cell: (info) => info.getValue(),
              sortFn: "auto",
            }),
          );
          setData({ records, columnNames, columns, truncated });
        } catch (err) {
          setError(formatUserFacingErrorMessage(err, "Failed to parse CSV/TSV"));
        }
      })
      .catch((err: unknown) => {
        if (
          cancelled ||
          (err instanceof DOMException && err.name === "AbortError")
        )
          return;
        setError(formatUserFacingErrorMessage(err, "Unknown error"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt, fileName, filePath]);

  const { records, columnNames, columns, truncated } = data;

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

  if (loading) {
    return (
      <div className="flex size-full items-center justify-center gap-2 text-muted-foreground">
        Loading... <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="size-full p-3">
        <Alert variant="destructive">
          <AlertTitle>Could not load this file</AlertTitle>
          <AlertDescription>
            <p>{error}</p>
            <QueryRetryButton
              retrying={false}
              onRetry={() => {
                setAttempt((current) => current + 1);
              }}
            />
          </AlertDescription>
        </Alert>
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
