import { useApiQuery } from "@/lib/api/hooks";
import { apiGet, apiGetText } from "@/lib/api/client";
import { ApiCallError } from "@/lib/api/types";
import { errorBackoffPollInterval } from "@/lib/api/poll-backoff";
import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "@/lib/jobs/constants";

const livePollIntervalMs = 5_000;

const terminalJobStatuses = new Set<string>([
  "completed",
  "failed",
  "deleted",
  "cancelled",
  "error",
]);

/**
 * The job id comes from the page URL (decoded), so it is encoded to stay one path segment: unencoded, an id like
 * `../../workspace/view/x` would make the browser request another same-origin route with the user's cookies.
 * These are API request URLs, which the readable-URL rule (`encodePathSegment`) does not cover.
 */
function jobApiUrl(jobId: string): string {
  return `/api/services/app-service/jobs/${encodeURIComponent(jobId)}`;
}

/**
 * Read as text (`apiGetText`), never parsed: a log whose whole body happens to be JSON must keep its exact
 * spelling, or the line numbers and folds the viewer draws would not match the file.
 *
 * A 404 is an empty log, not a failure: the job service answers 404 for `task_info/<id>/stdout|stderr` while the
 * log file does not exist, which is every job that has not written to that stream yet (queued, just started, or
 * one with no error output). A job id that does not exist is reported by the status query beside it; every other
 * status stays an error with its real message.
 */
async function fetchJobOutputText(url: string): Promise<string> {
  try {
    return await apiGetText(url);
  } catch (error) {
    if (error instanceof ApiCallError && error.status === 404) return "";
    throw error;
  }
}

/** The task as the job list shows it. Polls every 5 s while its status is active (`activeJobStatuses`), backs off after failed polls, and stops polling and caches once terminal. */
export function useJobDetail(jobId: string | null) {
  return useApiQuery<JobListItem>({
    queryKey: ["job-detail", jobId],
    queryFn: () =>
      apiGet<JobListItem>(jobApiUrl(jobId ?? "")),
    enabled: !!jobId,
    staleTime: (query) => {
      const status = query.state.data?.status;
      return status && terminalJobStatuses.has(status) ? Infinity : 0;
    },
    refetchInterval: (query) =>
      errorBackoffPollInterval(query) ??
      (query.state.data && activeJobStatuses.includes(query.state.data.status)
        ? livePollIntervalMs
        : false),
    refetchIntervalInBackground: false,
  });
}

/** `live` refetches every 5 s (with the shared failed-poll backoff) for a job still running; the caller turns it off at a terminal status. */
export function useJobOutput(
  jobId: string | null,
  outputType: "stdout" | "stderr",
  enabled: boolean,
  live = false,
) {
  return useApiQuery<string>({
    queryKey: ["job-output", jobId, outputType],
    queryFn: () =>
      fetchJobOutputText(`${jobApiUrl(jobId ?? "")}/${outputType}`),
    enabled: !!jobId && enabled,
    staleTime: 60_000,
    refetchInterval:
      live && enabled
        ? (query) => errorBackoffPollInterval(query) ?? livePollIntervalMs
        : false,
    refetchIntervalInBackground: false,
  });
}
