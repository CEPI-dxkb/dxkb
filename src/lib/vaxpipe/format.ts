import { isTerminalRunState, type VaxpipeRunSummary } from "./gowe-types";

/** "0s", "1m 5s", "1h 1m", "1d 1h"; "—" when unknown. */
export function formatRunDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${String(days)}d ${String(hours)}h`;
  if (hours > 0) return `${String(hours)}h ${String(minutes)}m`;
  if (minutes > 0) return `${String(minutes)}m ${String(secs)}s`;
  return `${String(secs)}s`;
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
