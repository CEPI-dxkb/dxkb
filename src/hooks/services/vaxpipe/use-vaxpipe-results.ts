"use client";

import {
  hashKey,
  useQueries,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useCallback } from "react";

import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { readWorkspaceFileText } from "@/hooks/services/workspace/use-workspace-file-text";
import {
  assembleBranch,
  type BranchResult,
  type ResultFileRead,
} from "@/lib/vaxpipe/results/branch";
import type {
  BranchFiles,
  ResultFile,
  ResultsManifest,
} from "@/lib/vaxpipe/results/types";
import type { WorkspaceRepository } from "@/lib/services/workspace/workspace-repository";

export type {
  BranchResult,
  BranchResultStatus,
} from "@/lib/vaxpipe/results/branch";

/** The size is in the key because the read is checked against it: a file rewritten to another size is a different read. */
const resultFileKey = (file: ResultFile) =>
  ["vaxpipe", "results-file", file.path, file.sizeBytes] as const;

type ResultFiles = [ResultFile, ResultFile, ResultFile];

/** The three files of a branch in `frequency`, `energySummary`, `energySamples` order, or `null` when one was not delivered. */
function completeFiles(branch: BranchFiles): ResultFiles | null {
  const { frequency, energySummary, energySamples } = branch;
  if (frequency === null || energySummary === null || energySamples === null) {
    return null;
  }
  return [frequency, energySummary, energySamples];
}

/**
 * Every file of every branch that has all three, in manifest order. A branch
 * missing one is not produced, so none of its files is read; a manifest the
 * gate rejected (`problems`) is not read at all.
 */
function filesToRead(manifest: ResultsManifest | undefined): ResultFile[] {
  if (manifest === undefined || manifest.problems.length > 0) return [];
  return manifest.branches.flatMap((branch) => completeFiles(branch) ?? []);
}

const utf8BomBytes = 3;

/**
 * The file's text, which must be the whole file. The preview route's own
 * `truncated` flag is not enough: a read cut at a line end, or a file that
 * differs from what GoWe listed, can still parse into a shorter table. So the
 * UTF-8 length of the text is compared with the listed size; a missing or zero
 * size (nothing to compare with) is skipped. A UTF-8 byte-order mark counts
 * toward the listed size but is dropped when the text is decoded, so a text
 * exactly one mark short of the listed size is the whole file.
 */
async function readResultFile(
  repository: Pick<WorkspaceRepository, "readTextStart">,
  file: ResultFile,
): Promise<string> {
  const text = await readWorkspaceFileText(repository, file.path);
  const bytesRead = new TextEncoder().encode(text).length;
  if (
    file.sizeBytes !== null &&
    file.sizeBytes > 0 &&
    bytesRead !== file.sizeBytes &&
    bytesRead + utf8BomBytes !== file.sizeBytes
  ) {
    throw new Error(
      `${file.basename} was not loaded in full ` +
        `(read ${String(bytesRead)} of ${String(file.sizeBytes)} bytes)`,
    );
  }
  return text;
}

function resultQuery(
  repository: Pick<WorkspaceRepository, "readTextStart">,
  file: ResultFile,
) {
  return {
    queryKey: resultFileKey(file),
    queryFn: () => readResultFile(repository, file),
    staleTime: 5 * 60 * 1000,
    // The Retry button is the retry: a failed read shows at once.
    retry: false,
  };
}

function readOf(
  file: ResultFile,
  result: UseQueryResult<string> | undefined,
): ResultFileRead {
  if (result === undefined) return { file, status: "loading" };
  if (result.isError) return { file, status: "error", error: result.error };
  if (result.isSuccess) return { file, status: "ready", text: result.data };
  return { file, status: "loading" };
}

/** A file of a branch that is not produced: absent, or present but not worth reading. */
function unreadOf(file: ResultFile | null): ResultFileRead {
  return file === null ? { file: null } : { file, status: "loading" };
}

interface CombinedResults {
  branches: BranchResult[];
  isLoading: boolean;
}

/**
 * Pairs the file reads with their branches (`results` are in `filesToRead`
 * order) and parses each complete branch. A module-level function, handed to
 * `useQueries` as `combine`, so the parse runs only when a read changes, not
 * on every render.
 */
function combineReads(
  manifest: ResultsManifest | undefined,
  results: UseQueryResult<string>[],
): CombinedResults {
  if (manifest === undefined || manifest.problems.length > 0) {
    return { branches: [], isLoading: false };
  }
  let offset = 0;
  const branches = manifest.branches.map((branch): BranchResult => {
    const files = completeFiles(branch);
    if (files === null) {
      return assembleBranch(branch.branch, {
        frequency: unreadOf(branch.frequency),
        energySummary: unreadOf(branch.energySummary),
        energySamples: unreadOf(branch.energySamples),
      });
    }
    const first = offset;
    offset += files.length;
    return assembleBranch(branch.branch, {
      frequency: readOf(files[0], results[first]),
      energySummary: readOf(files[1], results[first + 1]),
      energySamples: readOf(files[2], results[first + 2]),
    });
  });
  return {
    branches,
    isLoading: branches.some((branch) => branch.status === "loading"),
  };
}

/** Refetches the reads of `files` that failed; the ones that succeeded or are still loading are left alone. */
function retryFailedReads(
  queryClient: QueryClient,
  files: readonly ResultFile[],
): void {
  const hashes = new Set(files.map((file) => hashKey(resultFileKey(file))));
  void queryClient.refetchQueries({
    predicate: (query) =>
      query.state.status === "error" && hashes.has(query.queryHash),
  });
}

/**
 * A run's results as per-branch mutation rows. Reads each delivered file
 * through the workspace (one query per file, all at once; three per branch),
 * then parses and joins the three files of each branch. A branch fails alone:
 * `fetch-error` for a read that failed (or came back short: see
 * `readResultFile`), `invalid` for a file that does not parse, `not-produced`
 * for a branch the run delivered no file for. A missing manifest or one with
 * `problems` reads nothing and has no branches.
 *
 * `retry()` refetches only the reads that failed. `isLoading` is true while
 * any branch is still loading.
 */
export function useVaxpipeResults(manifest: ResultsManifest | undefined): {
  branches: BranchResult[];
  retry: () => void;
  isLoading: boolean;
} {
  const repository = useWorkspaceRepository();
  const queryClient = useQueryClient();
  const files = filesToRead(manifest);
  // `combine` re-runs on every render unless its identity is stable.
  const combine = useCallback(
    (results: UseQueryResult<string>[]) => combineReads(manifest, results),
    [manifest],
  );
  const { branches, isLoading } = useQueries({
    queries: files.map((file) => resultQuery(repository, file)),
    combine,
  });
  const retry = () => {
    retryFailedReads(queryClient, files);
  };
  return { branches, retry, isLoading };
}
