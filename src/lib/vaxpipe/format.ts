import { formatElapsedSeconds } from "@/lib/jobs/formatting";
import { isTerminalRunState, type VaxpipeRunSummary } from "./gowe-types";

/** A run's time by the Jobs rule, so it reads the same on its page and as a Jobs row. */
export function formatRunDuration(seconds: number | null | undefined): string {
  return formatElapsedSeconds(seconds);
}

function parseMs(timestamp: string | null): number | null {
  if (timestamp === null) return null;
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * How long the run has taken: a finished run's wall time (or its timestamps),
 * an active run's time since creation. Never negative; `null` when unknown.
 */
export function runElapsedSeconds(
  run: Pick<VaxpipeRunSummary, "state" | "createdAt" | "completedAt" | "wallSeconds">,
  nowMs: number,
): number | null {
  const createdMs = parseMs(run.createdAt);
  let seconds: number | null;
  if (isTerminalRunState(run.state)) {
    const completedMs = parseMs(run.completedAt);
    seconds =
      run.wallSeconds ??
      (createdMs !== null && completedMs !== null
        ? (completedMs - createdMs) / 1000
        : null);
  } else {
    seconds = createdMs !== null ? (nowMs - createdMs) / 1000 : run.wallSeconds;
  }
  return seconds === null ? null : Math.max(0, seconds);
}

/**
 * GoWe caps no log, and a failed relax can print megabytes; the end is where
 * the failure is. The task-log route and a run's `error.context.stderr` both
 * keep at most this many trailing characters.
 */
export const maxLogChars = 200_000;

/** The last `maxChars` characters of a log, which is where a failure shows. */
export function capLogTail(
  text: string,
  maxChars: number,
): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false };
  // A NaN or negative cap keeps nothing rather than everything.
  const cap = maxChars > 0 ? maxChars : 0;
  return { text: text.slice(text.length - cap), truncated: true };
}
