import type { JobListItem } from "@/types/workspace";
import { formatDate } from "@/lib/services/workspace/helpers";
import { encodeWorkspaceSegment } from "@/lib/services/workspace/path-utils";
import { encodePathSegment } from "@/lib/url";
import { activeJobStatuses, serviceNames } from "./constants";

const serviceNameMap = new Map<string, string>(
  serviceNames.map((entry) => [entry.value, entry.displayName]),
);

export function formatServiceName(app: string): string {
  if (!app) return "";
  const known = serviceNameMap.get(app);
  if (known) return known;
  return app
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

export function getOutputFile(job: JobListItem): string {
  return (
    job.output_file ?? ((job.parameters.output_file as string | undefined) ?? "")
  );
}

/** The job's output folder: the task's own field, or the parameter the form submitted; "" when it records neither. */
export function getOutputPath(job: JobListItem): string {
  const submitted = job.parameters.output_path;
  return job.output_path ?? (typeof submitted === "string" ? submitted : "");
}

export function getOutputName(job: JobListItem): string {
  const outputFile = getOutputFile(job);
  if (outputFile) return outputFile;
  return "\u2014";
}

/**
 * The job page (`/jobs/<id>`): status and logs while the job runs, its app's result view once it completes. A number
 * is accepted because callers read the id from untyped JSON (task metadata, the submit response).
 */
export function jobPageHref(jobId: string | number): string {
  return `/jobs/${encodePathSegment(String(jobId))}`;
}

/**
 * `undefined` when the job records no output location, is deleted, or is still active (the location is set at
 * submission, before any result exists).
 */
export function getJobResultHref(job: JobListItem): string | undefined {
  if (activeJobStatuses.includes(job.status) || job.status === "deleted") {
    return undefined;
  }
  const outputPath = getOutputPath(job);
  const outputFile = getOutputFile(job);
  if (!outputPath || !outputFile) return undefined;

  const segments = `${outputPath}/${outputFile}`
    .replace(/^\/+/, "")
    .split("/")
    .filter(Boolean);
  return `/workspace/${segments.map(encodeWorkspaceSegment).join("/")}`;
}

/** Whole seconds as words: "15s", "7m 33s", "2m", "1h 5m", "2h" (seconds drop once the span reaches an hour). */
export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return minutes > 0
      ? `${String(hours)}h ${String(minutes)}m`
      : `${String(hours)}h`;
  }
  if (minutes > 0) {
    return seconds > 0
      ? `${String(minutes)}m ${String(seconds)}s`
      : `${String(minutes)}m`;
  }
  return `${String(seconds)}s`;
}

/** `formatDuration` of a span that may be missing or invalid, which reads as an em dash. */
export function formatElapsedSeconds(seconds: number | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "\u2014";
  return formatDuration(seconds);
}

/**
 * A job's timestamp as the Jobs list shows dates, or an em dash when the job has not recorded one or the recorded
 * value does not parse (task fields come from untyped JSON, and "Invalid Date" would read as a date).
 */
export function formatTime(time: string | undefined): string {
  if (!time || toEpochSeconds(time) === undefined) return "\u2014";
  return formatDate(time);
}

/** A timestamp string as whole epoch seconds, or `undefined` when it is missing or does not parse. */
export function toEpochSeconds(time: string | undefined): number | undefined {
  if (!time) return undefined;
  const ms = Date.parse(time);
  return Number.isNaN(ms) ? undefined : Math.floor(ms / 1_000);
}

/** Whole seconds from one timestamp to another (never below zero), or `undefined` when either is missing. */
export function secondsBetween(
  from: string | undefined,
  to: string | undefined,
): number | undefined {
  const start = toEpochSeconds(from);
  const end = toEpochSeconds(to);
  if (start === undefined || end === undefined) return undefined;
  return Math.max(0, end - start);
}

/** How long a finished job ran: start to finish, or the task's own elapsed time when a timestamp is missing. */
export function runSeconds(job: JobListItem): number | undefined {
  return secondsBetween(job.start_time, job.completed_time) ?? job.elapsed_time;
}

/** A finished job's run time as text ("7m 33s"), or an em dash when the job recorded none. */
export function runTimeText(job: JobListItem): string {
  return formatElapsedSeconds(runSeconds(job));
}

// Hoisted: building an Intl object per call costs far more than formatting.
const unixTimestampFormat = new Intl.DateTimeFormat("en-US", {
  month: "numeric",
  day: "numeric",
  year: "2-digit",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatUnixTimestamp(ts: number | undefined): string {
  if (ts == null || !Number.isFinite(ts)) return "\u2014";
  const date = new Date(ts * 1000);
  // DateTimeFormat#format throws on an invalid date; toLocaleString did not.
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  return unixTimestampFormat.format(date);
}
