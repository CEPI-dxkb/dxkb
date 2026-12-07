import type { QueryState } from "@tanstack/react-query";
import { useApiQuery } from "@/lib/api/hooks";
import { apiCall } from "@/lib/api/client";
import { errorBackoffPollInterval } from "@/lib/api/poll-backoff";
import { activeJobStatuses, sumStatusCounts } from "@/lib/jobs/constants";
import { isInSubmitWindow } from "@/lib/jobs/recent-submit";

interface JobsSummaryData {
  taskSummary: Record<string, number>;
  appSummary: Record<string, number>;
}

interface UseJobsSummaryOptions {
  /** `false` fetches once, then only on demand (`refetch`). */
  poll?: boolean;
}

/** The service answers a record, or a one-element array holding it. The server's twin is `unwrapCounts` in `src/lib/app-service.ts`. */
function unwrapCounts(raw: unknown): Record<string, number> {
  return ((Array.isArray(raw) ? raw[0] : raw) ?? {}) as Record<string, number>;
}

/** How often to read while a job is queued or running (3 s), and otherwise (30 s); the pill's recent-jobs list follows the same rule. */
export function activeJobsPollInterval(
  taskSummary: Readonly<Record<string, number | undefined>> | undefined,
): number {
  return sumStatusCounts(taskSummary, activeJobStatuses) > 0 ? 3_000 : 30_000;
}

/** Shared by the full summary and the pill's task summary. Re-run after every fetch, so the submit window closes on its own. */
export function jobsSummaryRefetchInterval(poll: boolean) {
  return (query: {
    state: Pick<QueryState<{ taskSummary: Record<string, number> }>, "status" | "errorUpdateCount" | "data">;
  }) => {
    // Called first even when not polling, so the back-off keeps its last-success record.
    const backoff = errorBackoffPollInterval(query);
    if (!poll) return false;
    if (backoff !== undefined) return backoff;
    // Just after a submit, the new job may not be counted yet.
    if (isInSubmitWindow()) return 3_000;
    const data = query.state.data;
    if (!data) return 5_000;
    return activeJobsPollInterval(data.taskSummary);
  };
}

const jobsSummaryKey = (includeArchived: boolean) =>
  ["jobs-summary", includeArchived] as const;

/** What both summary queries share: the polling rule and the refetch on return to the tab. */
function summaryPollingOptions(poll: boolean) {
  return {
    refetchInterval: jobsSummaryRefetchInterval(poll),
    refetchIntervalInBackground: false,
    // The app default is off, and its 60 s stale time would skip most returns; a hidden tab does not poll.
    // "always" also refetches during error back-off, on purpose: a return to the tab is a manual retry.
    refetchOnWindowFocus: poll ? ("always" as const) : false,
  };
}

async function fetchTaskSummary(
  includeArchived: boolean,
): Promise<Pick<JobsSummaryData, "taskSummary">> {
  const data = await apiCall<{ summary: unknown }>(
    "/api/services/app-service/jobs/task-summary",
    { include_archived: includeArchived },
  );
  return { taskSummary: unwrapCounts(data.summary) };
}

async function fetchJobsSummary(
  includeArchived: boolean,
): Promise<JobsSummaryData> {
  const data = await apiCall<{
    taskSummary: unknown;
    appSummary: unknown;
  }>("/api/services/app-service/jobs/summary", {
    include_archived: includeArchived,
  });

  return {
    taskSummary: unwrapCounts(data.taskSummary),
    appSummary: unwrapCounts(data.appSummary),
  };
}

interface UseJobsTaskSummaryOptions extends UseJobsSummaryOptions {
  /**
   * On the Jobs page the full summary is already polled and holds the same task counts, so read its
   * key instead of polling a second query (two keys fetch separately, and `/summary` repeats the
   * `/task-summary` calls inside it). Only the page's default view shares: with `archived=true` the
   * page's key is the other `includeArchived` value.
   */
  sharedWithJobsPage?: boolean;
}

/** Task counts only (6 upstream AppService calls); keeps the `["jobs-summary"]` key prefix so existing invalidations refresh it. */
export function useJobsTaskSummary(
  includeArchived: boolean,
  { poll = true, sharedWithJobsPage = false }: UseJobsTaskSummaryOptions = {},
) {
  return useApiQuery<Pick<JobsSummaryData, "taskSummary">>({
    queryKey: sharedWithJobsPage
      ? jobsSummaryKey(includeArchived)
      : ["jobs-summary", "tasks", includeArchived],
    queryFn: () =>
      sharedWithJobsPage
        ? fetchJobsSummary(includeArchived)
        : fetchTaskSummary(includeArchived),
    ...summaryPollingOptions(poll),
  });
}

export function useJobsSummary(
  includeArchived: boolean,
  { poll = true }: UseJobsSummaryOptions = {},
) {
  return useApiQuery<JobsSummaryData>({
    queryKey: jobsSummaryKey(includeArchived),
    queryFn: () => fetchJobsSummary(includeArchived),
    ...summaryPollingOptions(poll),
  });
}
