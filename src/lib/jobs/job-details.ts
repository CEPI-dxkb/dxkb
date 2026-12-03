import { encodeWorkspaceSegment } from "@/lib/services/workspace/path-utils";
import type { JobListItem } from "@/types/workspace";
import {
  formatDuration,
  formatTime,
  getOutputFile,
  getOutputPath,
  toEpochSeconds,
} from "./formatting";

/**
 * The pure reading of a job for the Job details view (`JobDetailsView`): plain words for parameter keys, who ran the
 * job, what it asked the scheduler for, and how its parameters split into the Readable list's groups.
 */

/** The parameter the backend adds with the scheduler's request; the Readable list shows it as Scheduler settings. */
export const preflightKey = "_preflight";

/** Words a key spells in capitals wherever it appears (`db_type` reads "DB type"). */
const acronyms = new Map<string, string>([
  ["id", "ID"],
  ["ids", "IDs"],
  ["url", "URL"],
  ["cpu", "CPU"],
  ["cpus", "CPUs"],
  ["db", "DB"],
  ["dna", "DNA"],
  ["rna", "RNA"],
  ["sra", "SRA"],
  ["srr", "SRR"],
  ["gc", "GC"],
  ["blast", "BLAST"],
  ["fasta", "FASTA"],
  ["fastq", "FASTQ"],
  ["gff", "GFF"],
  ["vcf", "VCF"],
  ["json", "JSON"],
  ["evalue", "E-value"],
]);

/** A parameter key as words: `OUTPUT_FILE`, `output_file` and `outputFile` all read "Output file". */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .split(/[\s_\-.]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  const text = words.map((word) => acronyms.get(word) ?? word).join(" ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

export type ScalarValue = string | number | boolean;

export function isScalar(value: unknown): value is ScalarValue {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A list or an object, which the Readable list draws under its key rather than beside it. */
export function isStructured(value: unknown): boolean {
  return Array.isArray(value) || isRecord(value);
}

/** The workspace page of a value that is a workspace path (`/user@realm/home/...`), or `undefined`. */
export function workspaceHref(value: string): string | undefined {
  if (!/^\/[^/\s]+@[^/\s]+\//.test(value)) return undefined;
  const segments = value.replace(/^\/+/, "").split("/").filter(Boolean);
  return `/workspace/${segments.map(encodeWorkspaceSegment).join("/")}`;
}

/** Text with something in it, trimmed, or `undefined`. */
export function nonEmpty(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text === "" ? undefined : text;
}

/**
 * Who ran the job: the task's owner, else the user folder its output went to (`/chrescobar@bvbrc/home/…` reads
 * "chrescobar@bvbrc"), else `undefined`, so the row is left out. Real tasks can carry an empty `owner`.
 */
export function ownerOf(task: JobListItem): string | undefined {
  const owner = nonEmpty(task.owner);
  if (owner) return owner;
  return nonEmpty(getOutputPath(task).replace(/^\/+/, "").split("/")[0]);
}

/** The folder the job's output went to (`<output_path>/<output_file>`), the path alone without a name, or "". */
export function outputFolderOf(task: JobListItem): string {
  const outputPath = getOutputPath(task);
  const outputFile = getOutputFile(task);
  return outputPath && outputFile ? `${outputPath}/${outputFile}` : outputPath;
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function positive(value: unknown): number | undefined {
  const number = toNumber(value);
  return number !== undefined && number > 0 ? number : undefined;
}

/** "32G" or "32gb" as "32 GB"; a bare number is megabytes, as the scheduler reads it; other text as it is. */
function formatMemory(value: unknown): string | undefined {
  const number = toNumber(value);
  if (number !== undefined) {
    return number > 0 ? `${String(number)} MB` : undefined;
  }
  const text = nonEmpty(value);
  if (!text) return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*([KMGT])B?$/i.exec(text);
  if (!match) return text;
  return `${match[1]} ${match[2].toUpperCase()}B`;
}

function preflightOf(
  parameters: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const value = parameters[preflightKey];
  return isRecord(value) ? value : undefined;
}

export interface ResourceTile {
  label: string;
  value: string;
}

export interface ResourceRequest {
  /** CPU cores, Memory and Time limit, each only when the job asked for it. */
  tiles: ResourceTile[];
  /** The time limit in seconds, for the "Ran … of its … limit" bar. */
  limit?: number;
}

/** What the job asked the scheduler for: the task's `req_*` fields, else the `_preflight` parameter. */
export function resourceRequest(task: JobListItem): ResourceRequest {
  const preflight = preflightOf(task.parameters) ?? {};
  const cpu = positive(task.req_cpu ?? preflight.cpu);
  const memory = formatMemory(task.req_memory ?? preflight.memory);
  const limit = positive(task.req_runtime ?? preflight.runtime);
  const tiles: ResourceTile[] = [];
  if (cpu !== undefined) {
    tiles.push({
      label: cpu === 1 ? "CPU core" : "CPU cores",
      value: String(cpu),
    });
  }
  if (memory) tiles.push({ label: "Memory", value: memory });
  if (limit !== undefined) {
    tiles.push({ label: "Time limit", value: formatDuration(limit) });
  }
  return { tiles, limit };
}

export interface SchedulerRow {
  /** The field's path in `_preflight` (`policy_data.constraint`), unique, for a React key. */
  key: string;
  label: string;
  value: string;
}

/** Plain names for the scheduler fields, in the order they are listed; anything else is humanized from its key. */
const schedulerLabels = new Map<string, string>([
  ["runtime", "Time limit"],
  ["memory", "Memory"],
  ["cpu", "CPUs"],
  ["storage", "Storage"],
  ["constraint", "Constraint"],
  ["is_control_task", "Control task"],
]);

const schedulerOrder = [...schedulerLabels.keys()];

function yesNo(value: unknown): string | undefined {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const number = toNumber(value);
  if (number === undefined) return nonEmpty(value);
  return number === 0 ? "No" : "Yes";
}

function schedulerValue(key: string, value: unknown): string | undefined {
  if (key === "runtime") {
    const seconds = toNumber(value);
    return seconds === undefined ? nonEmpty(value) : formatDuration(seconds);
  }
  if (key === "memory") return formatMemory(value);
  if (key === "storage") {
    return toNumber(value) === 0 ? "None" : formatMemory(value);
  }
  if (key.startsWith("is_")) return yesNo(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return nonEmpty(value);
  if (value === null || value === undefined) return undefined;
  return JSON.stringify(value);
}

function schedulerRank(key: string): number {
  const index = schedulerOrder.indexOf(key);
  return index === -1 ? schedulerOrder.length : index;
}

/**
 * The `_preflight` parameter as flat label/value rows in plain words (a nested group such as `policy_data` is
 * flattened into its fields; runtime 7200 reads "2h", storage 0 "None", is_control_task 0 "No"), or `undefined` when
 * the job sent none. Rows with nothing in them are left out.
 */
export function schedulerRows(
  parameters: Record<string, unknown>,
): SchedulerRow[] | undefined {
  const preflight = preflightOf(parameters);
  if (!preflight) return undefined;
  const flat: { field: string; path: string; value: unknown }[] = [];
  for (const [key, value] of Object.entries(preflight)) {
    if (isRecord(value)) {
      for (const [nestedKey, nested] of Object.entries(value)) {
        flat.push({ field: nestedKey, path: `${key}.${nestedKey}`, value: nested });
      }
    } else {
      flat.push({ field: key, path: key, value });
    }
  }
  const rows: SchedulerRow[] = [];
  for (const { field, path, value } of flat.toSorted(
    (a, b) => schedulerRank(a.field) - schedulerRank(b.field),
  )) {
    if (isBlank(value)) continue;
    const text = schedulerValue(field, value);
    if (text === undefined) continue;
    rows.push({
      key: path,
      label:
        schedulerLabels.get(field) ?? humanizeKey(field.replace(/^is_/, "")),
      value: text,
    });
  }
  return rows.length > 0 ? rows : undefined;
}

export type ParameterEntry = readonly [key: string, value: unknown];

export interface ReadableParameters {
  /** Single values (text, numbers, yes/no, and unset ones), in submission order. */
  settings: ParameterEntry[];
  /** Lists and objects, in submission order. */
  groups: ParameterEntry[];
  /** The `_preflight` rows, which then leave the other two groups; `undefined` when there are none. */
  scheduler?: SchedulerRow[];
}

/** The parameters as the Readable list groups them. A `_preflight` with nothing to show stays an ordinary entry. */
export function readableParameters(
  parameters: Record<string, unknown>,
): ReadableParameters {
  const scheduler = schedulerRows(parameters);
  const settings: ParameterEntry[] = [];
  const groups: ParameterEntry[] = [];
  for (const [key, value] of Object.entries(parameters)) {
    if (scheduler && key === preflightKey) continue;
    if (isStructured(value)) groups.push([key, value]);
    else settings.push([key, value]);
  }
  return { settings, groups, scheduler };
}

/**
 * A task key the page already draws, or one it must not echo, and the value the page can read for it. A value the
 * page cannot read (a `req_memory` it cannot parse, a `start_time` that is not a date) shows nowhere else, so it
 * stays an "Other field".
 */
interface ShownTaskField {
  /** Where the page shows the key, or why it is not echoed. */
  reason: string;
  /** True when the page draws this value; omitted when it is drawn (or withheld) whatever the value. */
  isShown?: (value: unknown) => boolean;
}

function isDate(value: unknown): boolean {
  return typeof value === "string" && toEpochSeconds(value) !== undefined;
}

/** The keys `otherTaskFields` leaves out while the page shows their value (or must not echo them), each with why. */
const shownTaskFields = new Map<string, ShownTaskField>([
  ["id", { reason: "the header names the job by it" }],
  ["app", { reason: "the header and the Service fact name the service" }],
  ["status", { reason: "the header's status badge" }],
  ["submit_time", { reason: "Submitted in the Timeline", isShown: isDate }],
  ["start_time", { reason: "Started in the Timeline", isShown: isDate }],
  ["completed_time", { reason: "Finished in the Timeline", isShown: isDate }],
  [
    "elapsed_time",
    {
      reason: "the run time of the header and Timeline, which falls back to it",
      isShown: (value) => typeof value === "number" && Number.isFinite(value),
    },
  ],
  [
    "owner",
    {
      reason: "the Owner fact; an empty owner is empty here too",
      isShown: (value) => nonEmpty(value) !== undefined,
    },
  ],
  ["parameters", { reason: "the Parameters themselves" }],
  [
    "output_path",
    {
      reason: "the Output folder card",
      isShown: (value) => nonEmpty(value) !== undefined,
    },
  ],
  [
    "output_file",
    {
      reason: "the Output folder card and the header's name for the job",
      isShown: (value) => nonEmpty(value) !== undefined,
    },
  ],
  [
    "req_cpu",
    { reason: "the CPU cores tile", isShown: (value) => positive(value) !== undefined },
  ],
  [
    "req_memory",
    {
      reason: "the Memory tile",
      isShown: (value) => formatMemory(value) !== undefined,
    },
  ],
  [
    "req_runtime",
    {
      reason: "the Time limit tile",
      isShown: (value) => positive(value) !== undefined,
    },
  ],
  [
    "app_spec",
    { reason: "the service's definition, whose label is the Service fact; not a job field" },
  ],
]);

/** A value with nothing to show: unset, blank text, or an empty list or object. `0` and `false` are values. */
function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return isRecord(value) && Object.keys(value).length === 0;
}

/**
 * The task's own fields the Job details page does not show elsewhere, in the order the task has them: whatever the
 * job service attaches beyond the known ones (a hostname, a parent id, the scheduler's `req_*` policy). Unset and
 * empty values are left out, and so are the fields in `shownTaskFields` while the page draws their value.
 */
export function otherTaskFields(task: JobListItem): ParameterEntry[] {
  const fields: Record<string, unknown> = { ...task };
  const entries: ParameterEntry[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (isBlank(value)) continue;
    const shown = shownTaskFields.get(key);
    if (shown && (shown.isShown?.(value) ?? true)) continue;
    entries.push([key, value]);
  }
  return entries;
}

/**
 * A `*_time` field's date as the page writes dates ("11/30/26, 10:56 PM"), or `undefined` when the key is not a time
 * or the value is not a date string, which then shows as it is.
 */
export function timeFieldText(key: string, value: unknown): string | undefined {
  if (!key.endsWith("_time") || typeof value !== "string") return undefined;
  return toEpochSeconds(value) === undefined ? undefined : formatTime(value);
}
