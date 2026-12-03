import { formatUserFacingErrorMessage } from "@/lib/utils";

import { joinBranch } from "./join";
import {
  parseEnergySamplesCsv,
  parseEnergySummaryCsv,
  parseFrequencyCsv,
} from "./parse";
import {
  branchLabels,
  type BranchMutationRow,
  type ResultFile,
  type VaxpipeBranch,
} from "./types";

/**
 * Turns the three files read for one design method into what the dashboard
 * shows: its joined mutation rows, or the reason it has none. Browser-safe and
 * pure, so the results hook keeps its React part to reading the files.
 */

export type BranchResultStatus =
  | "loading"
  | "ready"
  | "fetch-error"
  | "invalid"
  | "not-produced";

export interface BranchResult {
  branch: VaxpipeBranch;
  status: BranchResultStatus;
  /** Empty unless `status` is `ready`. */
  rows: BranchMutationRow[];
  quartilesRecomputed: boolean;
  /**
   * Set for `fetch-error`, `invalid` and `not-produced`: the real reason,
   * naming the file. `null` while loading and when ready.
   */
  error: string | null;
}

export type ResultFileField = "frequency" | "energySummary" | "energySamples";

/** The order the three files are read, listed and named in. */
export const resultFileFields: readonly ResultFileField[] = [
  "frequency",
  "energySummary",
  "energySamples",
];

const fieldWording: Record<ResultFileField, string> = {
  frequency: "frequency",
  energySummary: "energy summary",
  energySamples: "energy samples",
};

/** How far the read of one file has got; `file: null` is a file the run did not deliver. */
export type ResultFileRead =
  | { file: null }
  | { file: ResultFile; status: "loading" }
  | { file: ResultFile; status: "ready"; text: string }
  | { file: ResultFile; status: "error"; error: unknown };

function outcome(
  branch: VaxpipeBranch,
  status: BranchResultStatus,
  error: string | null,
): BranchResult {
  return { branch, status, rows: [], quartilesRecomputed: false, error };
}

/** "ESM did not deliver its energy summary and energy samples files." */
function notProducedMessage(
  branch: VaxpipeBranch,
  absent: readonly ResultFileField[],
): string {
  const names = absent.map((field) => fieldWording[field]);
  const last = names.pop() ?? "";
  const list = names.length > 0 ? `${names.join(", ")} and ${last}` : last;
  const noun = absent.length > 1 ? "files" : "file";
  return `${branchLabels[branch]} did not deliver its ${list} ${noun}.`;
}

/** The failure's own message, led by the file it is about unless it already names it. */
function readFailure(file: ResultFile, error: unknown): string {
  const message = formatUserFacingErrorMessage(
    error,
    "The file could not be read.",
  );
  return message.includes(file.basename)
    ? message
    : `${file.basename}: ${message}`;
}

function failureOf(read: ResultFileRead): string[] {
  return read.file !== null && "error" in read
    ? [readFailure(read.file, read.error)]
    : [];
}

function readyOf(
  read: ResultFileRead,
): { file: ResultFile; text: string } | null {
  return read.file !== null && "text" in read
    ? { file: read.file, text: read.text }
    : null;
}

/**
 * Priority: a file the run did not deliver (nothing to retry) comes first, then
 * a failed read (retryable), then a file still loading; only when all three
 * texts are in are they parsed and joined. A parse or join failure is
 * `invalid` and carries the parser's message, which names the file and line.
 */
export function assembleBranch(
  branch: VaxpipeBranch,
  reads: Record<ResultFileField, ResultFileRead>,
): BranchResult {
  const absent = resultFileFields.filter((field) => reads[field].file === null);
  if (absent.length > 0) {
    return outcome(branch, "not-produced", notProducedMessage(branch, absent));
  }

  const failures = resultFileFields.flatMap((field) => failureOf(reads[field]));
  if (failures.length > 0) {
    return outcome(branch, "fetch-error", failures.join("; "));
  }

  const frequency = readyOf(reads.frequency);
  const summary = readyOf(reads.energySummary);
  const samples = readyOf(reads.energySamples);
  if (frequency === null || summary === null || samples === null) {
    return outcome(branch, "loading", null);
  }

  try {
    const joined = joinBranch(
      parseFrequencyCsv(frequency.text, frequency.file.basename),
      parseEnergySummaryCsv(summary.text, summary.file.basename),
      parseEnergySamplesCsv(samples.text, samples.file.basename),
    );
    return { branch, status: "ready", ...joined, error: null };
  } catch (error) {
    return outcome(
      branch,
      "invalid",
      formatUserFacingErrorMessage(error, "The result files could not be read."),
    );
  }
}
