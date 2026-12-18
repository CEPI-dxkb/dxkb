/**
 * The Jobs list's Status filter: the groups a user picks, the backend statuses (`service_status`)
 * each stands for, and the read cap of a filter that spans several of them. Import-free, so the
 * list route and the browser share it.
 */

/** The Status filter's groups, in the order the filter lists them and the URL writes them. */
export const jobStatusGroups = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;

export type JobStatusGroup = (typeof jobStatusGroups)[number];

/** Every status the backend gives a job (`service_status`). */
export const jobStatuses = [
  "pending",
  "queued",
  "init",
  "running",
  "in-progress",
  "completed",
  "failed",
  "cancelled",
  "error",
  "deleted",
] as const;

/** Waiting to start. Legacy BV-BRC-Web counts `queued + pending + init`. */
export const queuedJobStatuses = ["queued", "pending", "init"] as const;

export const runningJobStatuses = ["running", "in-progress"] as const;

export const failedJobStatuses = ["failed", "error"] as const;

export const activeJobStatuses: readonly string[] = [
  ...queuedJobStatuses,
  ...runningJobStatuses,
];

/** The statuses a job never leaves: every status that is not queued or running. */
export const terminalJobStatuses = jobStatuses.filter(
  (status) => !activeJobStatuses.includes(status),
);

const groupStatuses: Record<JobStatusGroup, readonly string[]> = {
  queued: queuedJobStatuses,
  running: runningJobStatuses,
  completed: ["completed"],
  failed: failedJobStatuses,
};

export function isJobStatusGroup(value: string): value is JobStatusGroup {
  return (jobStatusGroups as readonly string[]).includes(value);
}

/** The groups in canonical (`jobStatusGroups`) order, each once. */
export function canonicalStatusGroups(
  groups: readonly JobStatusGroup[],
): JobStatusGroup[] {
  return jobStatusGroups.filter((group) => groups.includes(group));
}

/**
 * The backend statuses the groups stand for, in canonical group order. The multi-status read gives
 * a tie between two statuses to the one listed first here.
 */
export function rawStatusesFor(groups: readonly JobStatusGroup[]): string[] {
  return canonicalStatusGroups(groups).flatMap((group) => groupStatuses[group]);
}

/**
 * How many rows of each status a read across several statuses may need. The backend filters one
 * exact status per call, so such a read fetches every status's rows up to the page's end and
 * merges them; past this many it refuses, and the pager stops there.
 */
export const multiStatusReadCap = 5000;

/** A Status filter's read cap, with advice worded by the pick. */
export interface StatusReadCap {
  /** The most rows the list can page through. */
  rows: number;
  /** The route's refusal of a read past `rows`. */
  refusal: string;
  /** The footer's advice, after "Showing the first 5,000 of N jobs." */
  footerAdvice: string;
}

/** The cap in the messages below; it must read as `multiStatusReadCap`. */
const capText = "5,000";

const severalGroupsCap: StatusReadCap = {
  rows: multiStatusReadCap,
  refusal: `A filter with more than one status can page through its first ${capText} jobs. Choose a single status, or narrow the dates, to see older jobs.`,
  footerAdvice: "Choose a single status, or narrow the dates, to page further.",
};

// One group can still be several backend statuses (Failed is failed and error), so only the dates narrow it.
const oneGroupCap: StatusReadCap = {
  rows: multiStatusReadCap,
  refusal: `A filter on one status group can page through its first ${capText} jobs. Narrow the dates to see older jobs.`,
  footerAdvice: "Narrow the dates to page further.",
};

function groupOf(status: string): string {
  return (
    jobStatusGroups.find((group) => groupStatuses[group].includes(status)) ??
    status
  );
}

/**
 * The read cap of a Status filter on these backend statuses (`rawStatusesFor`), or undefined when
 * one backend call serves it (no status, or one).
 */
export function readCapFor(
  rawStatuses: readonly string[],
): StatusReadCap | undefined {
  if (rawStatuses.length <= 1) return undefined;
  return new Set(rawStatuses.map(groupOf)).size > 1
    ? severalGroupsCap
    : oneGroupCap;
}

/** Why a read of `rawStatuses` from `offset` is refused, or undefined when it is within its cap. */
export function readCapRefusal(
  rawStatuses: readonly string[],
  offset: number,
  limit: number,
): string | undefined {
  const cap = readCapFor(rawStatuses);
  return cap && offset + limit > cap.rows ? cap.refusal : undefined;
}

/**
 * Merges lists that are each sorted by `compare` into one sorted list. Only the lists' heads are
 * compared, so each list's own order is kept even where `compare` disagrees with it, and a tie
 * goes to the earlier list.
 */
export function mergeSortedLists<T>(
  lists: readonly (readonly T[])[],
  compare: (a: T, b: T) => number,
): T[] {
  const heads = lists.map(() => 0);
  const total = lists.reduce((sum, list) => sum + list.length, 0);
  const merged: T[] = [];
  while (merged.length < total) {
    let pick = -1;
    lists.forEach((list, index) => {
      if (heads[index] >= list.length) return;
      if (pick === -1 || compare(list[heads[index]], lists[pick][heads[pick]]) < 0) {
        pick = index;
      }
    });
    merged.push(lists[pick][heads[pick]]);
    heads[pick] += 1;
  }
  return merged;
}
