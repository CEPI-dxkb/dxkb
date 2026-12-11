import { keepPreviousData } from "@tanstack/react-query";
import { useApiQuery } from "@/lib/api/hooks";
import { apiCall } from "@/lib/api/client";
import { errorBackoffPollInterval } from "@/lib/api/poll-backoff";
import type { JobListItem, JobStatus } from "@/types/workspace";
import { elapsedClockPattern, elapsedTimeSeconds } from "@/lib/jobs/elapsed-time";
import type { JobStatusGroup } from "@/lib/jobs/status-groups";

type FieldPath = (string | number)[];

const validJobStatuses = new Set<string>([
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
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function valueType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && Number.isNaN(value)) return "NaN";
  return typeof value;
}

function formatPath(path: FieldPath): string {
  return path
    .map((segment, index) =>
      typeof segment === "number"
        ? `[${String(segment)}]`
        : index === 0
          ? segment
          : `.${segment}`,
    )
    .join("");
}

function fail(message: string, path: FieldPath): never {
  const suffix = path.length > 0 ? `\n  → at ${formatPath(path)}` : "";
  throw new Error(`Invalid jobs response: ✖ ${message}${suffix}`);
}

function expectString(value: unknown, path: FieldPath): string {
  if (typeof value !== "string") {
    fail(`Invalid input: expected string, received ${valueType(value)}`, path);
  }
  return value;
}

function expectNonEmptyString(value: unknown, path: FieldPath): string {
  const str = expectString(value, path);
  if (str.length === 0) {
    fail("Too small: expected string to have >=1 characters", path);
  }
  return str;
}

function expectOptionalString(value: unknown, path: FieldPath): string | undefined {
  if (value === undefined) return undefined;
  return expectString(value, path);
}

function expectOptionalNonEmptyString(
  value: unknown,
  path: FieldPath,
): string | undefined {
  if (value === undefined) return undefined;
  return expectNonEmptyString(value, path);
}

function expectNonNegativeSafeInt(value: unknown, path: FieldPath): number {
  if (typeof value !== "number") {
    fail(`Invalid input: expected number, received ${valueType(value)}`, path);
  }
  if (!Number.isSafeInteger(value)) {
    fail("Invalid input: expected int, received number", path);
  }
  if (value < 0) {
    fail("Too small: expected number to be >=0", path);
  }
  return value;
}

function parseJobId(value: unknown, path: FieldPath): string {
  if (typeof value === "string") {
    if (value.length === 0) {
      fail("Too small: expected string to have >=1 characters", path);
    }
    return value;
  }
  if (typeof value === "number") {
    return String(expectNonNegativeSafeInt(value, path));
  }
  fail(
    `Invalid input: expected string or number, received ${valueType(value)}`,
    path,
  );
}

function parseJobStatus(value: unknown, path: FieldPath): JobStatus {
  if (typeof value !== "string" || !validJobStatuses.has(value)) {
    fail(
      `Invalid option: expected valid job status, received ${valueType(value)}`,
      path,
    );
  }
  return value as JobStatus;
}

function parseOptionalElapsedTime(
  value: unknown,
  path: FieldPath,
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      fail(`Invalid input: expected number, received ${valueType(value)}`, path);
    }
    if (value < 0) {
      fail("Too small: expected number to be >=0", path);
    }
    return elapsedTimeSeconds(value);
  }
  if (typeof value === "string") {
    if (value === "" || elapsedClockPattern.test(value)) {
      return elapsedTimeSeconds(value);
    }
    fail("Invalid string: expected elapsed time in H:MM:SS format", path);
  }
  fail(
    `Invalid input: expected number or string, received ${valueType(value)}`,
    path,
  );
}

function parseOptionalAppSpec(value: unknown, path: FieldPath): void {
  if (value === undefined) return;
  if (!isPlainObject(value)) {
    fail(`Invalid input: expected object, received ${valueType(value)}`, path);
  }
  expectString(value.id, [...path, "id"]);
  expectString(value.script, [...path, "script"]);
  expectString(value.label, [...path, "label"]);
  expectString(value.description, [...path, "description"]);
}

function parseJob(raw: unknown, path: FieldPath): JobListItem {
  if (!isPlainObject(raw)) {
    fail(`Invalid input: expected object, received ${valueType(raw)}`, path);
  }

  const id = parseJobId(raw.id, [...path, "id"]);
  expectNonEmptyString(raw.app, [...path, "app"]);
  parseJobStatus(raw.status, [...path, "status"]);
  expectString(raw.submit_time, [...path, "submit_time"]);
  expectOptionalString(raw.start_time, [...path, "start_time"]);
  expectOptionalString(raw.completed_time, [...path, "completed_time"]);

  const owner = expectOptionalNonEmptyString(raw.owner, [...path, "owner"]);
  const userId = expectOptionalNonEmptyString(raw.user_id, [...path, "user_id"]);

  if (!isPlainObject(raw.parameters)) {
    fail(
      `Invalid input: expected object, received ${valueType(raw.parameters)}`,
      [...path, "parameters"],
    );
  }

  expectOptionalString(raw.output_path, [...path, "output_path"]);
  expectOptionalString(raw.output_file, [...path, "output_file"]);
  parseOptionalAppSpec(raw.app_spec, [...path, "app_spec"]);

  const hasElapsedTime = raw.elapsed_time !== undefined;
  const elapsedTime = parseOptionalElapsedTime(raw.elapsed_time, [
    ...path,
    "elapsed_time",
  ]);

  expectOptionalString(raw.req_memory, [...path, "req_memory"]);
  if (raw.req_cpu !== undefined) {
    if (typeof raw.req_cpu !== "number" || !Number.isFinite(raw.req_cpu)) {
      fail(
        `Invalid input: expected number, received ${valueType(raw.req_cpu)}`,
        [...path, "req_cpu"],
      );
    }
  }
  expectOptionalString(raw.req_runtime, [...path, "req_runtime"]);

  const resolvedOwner = owner ?? userId;
  if (resolvedOwner === undefined) {
    fail("Expected owner or user_id", [...path, "owner"]);
  }

  const normalized: Record<string, unknown> = {
    ...raw,
    id,
    owner: resolvedOwner,
  };
  if (hasElapsedTime) {
    normalized.elapsed_time = elapsedTime;
  }

  return normalized as unknown as JobListItem;
}

export function parseJobsResponse(data: unknown): UseJobsDataResult {
  if (!isPlainObject(data)) {
    fail(`Invalid input: expected object, received ${valueType(data)}`, []);
  }

  const totalTasks = expectNonNegativeSafeInt(data.totalTasks, ["totalTasks"]);

  if (!Array.isArray(data.jobs)) {
    fail(
      `Invalid input: expected array, received ${valueType(data.jobs)}`,
      ["jobs"],
    );
  }

  let rawJobs: unknown[];
  let pathPrefix: FieldPath;
  if (data.jobs.length > 0 && Array.isArray(data.jobs[0])) {
    if (data.jobs.length !== 1) {
      fail("Invalid input: expected single nested jobs array", ["jobs"]);
    }
    rawJobs = data.jobs[0];
    pathPrefix = ["jobs", 0];
  } else {
    rawJobs = data.jobs;
    pathPrefix = ["jobs"];
  }

  const jobs = rawJobs.map((job, index) => parseJob(job, [...pathPrefix, index]));
  return { jobs, totalTasks };
}

interface UseJobsDataParams {
  offset: number;
  limit: number;
  includeArchived: boolean;
  sortField: string;
  sortOrder: "asc" | "desc";
  app?: string;
  startTime?: string;
  endTime?: string;
  /** The Status filter's groups, which the server expands and filters by; none, or empty, for every status. */
  statuses?: readonly JobStatusGroup[];
  refetchInterval?: number | false;
  enabled?: boolean;
  staleTime?: number;
}

interface UseJobsDataResult {
  jobs: JobListItem[];
  totalTasks: number;
}

/** The most rows one `enumerate-tasks-filtered` request may ask for (its route's cap). */
export const maxJobsReadLimit = 1000;

/**
 * The BV-BRC rows from `offset`, `limit` of them. A `limit` over the route's cap (a Jobs page also
 * reads the rows before it to place the Vaxpipe runs) is read in parallel requests of at most
 * `maxJobsReadLimit` rows, joined in order; the total is the first answer's.
 */
export function jobsDataQueryOptions(
  params: Omit<UseJobsDataParams, "refetchInterval" | "enabled" | "staleTime">,
) {
  const {
    offset, limit, includeArchived,
    sortField, sortOrder, app,
    startTime, endTime,
  } = params;
  // Left out of the body when empty, so an unfiltered read is the request it always was.
  const statuses = params.statuses?.length ? params.statuses : undefined;
  const readRows = async (from: number, count: number) => {
    const data = await apiCall<unknown>(
      "/api/services/app-service/jobs/enumerate-tasks-filtered",
      {
        offset: from,
        limit: count,
        include_archived: includeArchived,
        sort_field: sortField,
        sort_order: sortOrder,
        app,
        start_time: startTime,
        end_time: endTime,
        statuses,
      },
    );
    return parseJobsResponse(data);
  };
  return {
    queryKey: [
      "jobs-filtered", offset, limit, includeArchived,
      sortField, sortOrder, app, startTime, endTime, statuses,
    ],
    queryFn: async (): Promise<UseJobsDataResult> => {
      const starts = Array.from(
        { length: Math.ceil(limit / maxJobsReadLimit) },
        (_, index) => offset + index * maxJobsReadLimit,
      );
      const answers = await Promise.all(
        starts.map((from) =>
          readRows(from, Math.min(maxJobsReadLimit, offset + limit - from)),
        ),
      );
      if (answers.length === 1) return answers[0];
      return {
        jobs: answers.flatMap((answer) => answer.jobs),
        totalTasks: answers[0].totalTasks,
      };
    },
  };
}

export function useJobsData(params: UseJobsDataParams) {
  const {
    refetchInterval = 10_000,
    enabled = true,
    staleTime,
    ...pageParams
  } = params;

  return useApiQuery<UseJobsDataResult>({
    ...jobsDataQueryOptions(pageParams),
    enabled,
    // Only when set: an explicit undefined would override the client default.
    ...(staleTime === undefined ? {} : { staleTime }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      // Called first even when not polling so the back-off keeps its last-success record.
      const backoff = errorBackoffPollInterval(query);
      if (refetchInterval === false) return false;
      return backoff ?? refetchInterval;
    },
    refetchIntervalInBackground: false,
  });
}
