"use client";

import { useQuery } from "@tanstack/react-query";
import { parse } from "csv-parse/sync";

import { trimTruncatedCsvToCompleteRecords } from "@/components/workspace/file-viewer/viewers/csv-preview-utils";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { workspaceCsvPreviewKey } from "@/lib/services/workspace/workspace-query-keys";

export const csvPreviewMaxBytes = 5 * 1024 * 1024;

export type CsvRow = Record<string, string>;

export interface CsvPreview {
  records: CsvRow[];
  columnNames: string[];
  truncated: boolean;
}

function parseCsvPreview(
  text: string,
  truncated: boolean,
  delimiter: string,
): CsvPreview {
  const records: CsvRow[] = parse(
    truncated ? trimTruncatedCsvToCompleteRecords(text) : text,
    {
      delimiter,
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
    },
  );
  const columnNames = records[0] ? Object.keys(records[0]) : [];
  return { records, columnNames, truncated };
}

/**
 * The first 5 MB of a workspace CSV/TSV, parsed once and kept for five minutes. The
 * Retry button is the retry, so a failed read shows at once.
 */
export function useWorkspaceCsvPreview(
  filePath: string,
  fileName: string,
  objectId: string,
) {
  const repository = useWorkspaceRepository();
  const delimiter = fileName.endsWith(".tsv") ? "\t" : ",";
  return useQuery<CsvPreview>({
    queryKey: workspaceCsvPreviewKey(filePath, objectId),
    queryFn: async () => {
      const { text, truncated } = await repository.readTextStart(
        filePath,
        csvPreviewMaxBytes,
      );
      return parseCsvPreview(text, truncated, delimiter);
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}
