/**
 * Browser-safe GoWe shapes for Vaxpipe run monitoring, plus the narrowing
 * helpers that read GoWe's untrusted JSON. Shared by the server routes and the
 * client, so this module must stay free of `server-only` imports.
 */

import { ApiCallError } from "@/lib/api/types";

/** What a server's answer says when its `GOWE_API_URL` is not set; `goweCall` words the failure with it. */
export const goweNotConfiguredText = "is not configured";

/**
 * A GoWe call the server answered with "this deployment has no GoWe" (503 from `goweCall`), as the
 * browser sees it. The Jobs page lists no Vaxpipe runs then and says nothing: the person reading it
 * cannot set the variable, and most never meant to use Vaxpipe here.
 */
export function isGoweNotConfigured(error: unknown): boolean {
  return (
    error instanceof ApiCallError &&
    error.status === 503 &&
    error.message.includes(goweNotConfiguredText)
  );
}

export const runStates = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;
export type VaxpipeRunState = (typeof runStates)[number];

export const stepStates = [
  "WAITING",
  "READY",
  "DISPATCHED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "SKIPPED",
] as const;
export type VaxpipeStepState = (typeof stepStates)[number];

const terminalRunStates: readonly VaxpipeRunState[] = [
  "COMPLETED",
  "FAILED",
  "CANCELLED",
];

export function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

/** Non-empty strings only. */
export function asString(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

/** Finite numbers only. */
export function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * A timestamp string that parses to a moment after the Unix epoch. Go encodes
 * an unset `time.Time` as "0001-01-01T00:00:00Z", which would otherwise read
 * as a run that finished two thousand years ago.
 */
export function asTimestamp(v: unknown): string | null {
  const text = asString(v);
  if (text === null) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) && ms > 0 ? text : null;
}

function normalizeState<T extends string>(
  v: unknown,
  states: readonly T[],
): T | null {
  if (typeof v !== "string") return null;
  const upper = v.toUpperCase();
  return states.find((state) => state === upper) ?? null;
}

/** Upper-cases a GoWe run state; an unknown state is `null`. */
export function normalizeRunState(v: unknown): VaxpipeRunState | null {
  return normalizeState(v, runStates);
}

export function normalizeStepState(v: unknown): VaxpipeStepState | null {
  return normalizeState(v, stepStates);
}

/** COMPLETED, FAILED or CANCELLED in any case; an unknown state is not terminal. */
export function isTerminalRunState(v: unknown): boolean {
  const state = normalizeRunState(v);
  return state !== null && terminalRunStates.includes(state);
}

/** PENDING or RUNNING in any case: the run is going, so a list polls for it and its duration still grows. An unknown state is not active. */
export function isActiveRunState(v: unknown): boolean {
  const state = normalizeRunState(v);
  return state === "PENDING" || state === "RUNNING";
}

export interface VaxpipeStepNode {
  /** Unique path: "consensus", "consensus/sub_child1/esm_sampling". */
  key: string;
  stepId: string;
  /** 0 = top level. */
  depth: number;
  state: VaxpipeStepState | null;
  rawState: string;
  wallSeconds: number | null;
  taskCount: number;
  /** No expandable child report. */
  isLeaf: boolean;
  /** Submission that serves this node's task logs (the CHILD id for nested nodes). */
  ownerSubmissionId: string;
  /** First FAILED task, else first task, else null. */
  logTaskId: string | null;
}

export interface VaxpipeProgress {
  total: number;
  completed: number;
  failed: number;
  skipped: number;
  running: number;
  /** completed + failed + skipped */
  finished: number;
  /** null when total === 0 */
  percent: number | null;
  /** Leaf steps only. */
  runningStepIds: string[];
}

export interface VaxpipeRunError {
  /** e.g. "OUTPUT_STAGING_FAILED" */
  code: string | null;
  message: string | null;
  stepId: string | null;
  taskId: string | null;
  exitCode: number | null;
  stderr: string | null;
}

export interface VaxpipeRunSummary {
  id: string;
  state: string;
  normalizedState: VaxpipeRunState | null;
  workflowName: string | null;
  sample: string | null;
  createdAt: string | null;
  completedAt: string | null;
  wallSeconds: number | null;
  /** "ws://…" as sent. */
  outputDestination: string | null;
  outputState: "uploading" | "delivered" | "upload_failed" | null;
  error: VaxpipeRunError | null;
}

export interface VaxpipeRunSnapshot {
  run: VaxpipeRunSummary;
  progress: VaxpipeProgress;
  steps: VaxpipeStepNode[];
}

export interface VaxpipeRunListItem {
  id: string;
  state: string;
  sample: string | null;
  /**
   * The name the user gave the run's output, the last segment of its `output_destination` (GoWe has
   * no output-name field of its own). `null` when the list's row does not carry the destination.
   */
  outputName: string | null;
  workflowName: string | null;
  createdAt: string | null;
  completedAt: string | null;
}

export interface VaxpipeRunsList {
  runs: VaxpipeRunListItem[];
  hasMore: boolean;
}

export interface VaxpipeTaskLog {
  taskId: string;
  stepId: string | null;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

export interface VaxpipeCancelResult {
  id: string;
  state: string;
  stepsCancelled: number;
  tasksCancelled: number;
}

/** `labels.sample`, else `inputs.sample`, else null. */
export function sampleOf(record: Record<string, unknown>): string | null {
  return (
    asString(asRecord(record.labels)?.sample) ??
    asString(asRecord(record.inputs)?.sample)
  );
}
