import { useApiQuery } from "@/lib/api/hooks";
import { apiGet } from "@/lib/api/client";
import { ApiCallError } from "@/lib/api/types";
import { errorBackoffPollInterval } from "@/lib/api/poll-backoff";
import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "@/lib/jobs/constants";

const livePollIntervalMs = 5_000;

/**
 * The job id comes from the page URL (decoded), so it is encoded to stay one path segment: unencoded, an id like
 * `../../workspace/view/x` would make the browser request another same-origin route with the user's cookies.
 * These are API request URLs, which the readable-URL rule (`encodePathSegment`) does not cover.
 */
function jobApiUrl(jobId: string): string {
  return `/api/services/app-service/jobs/${encodeURIComponent(jobId)}`;
}

/**
 * `apiGet` answers an empty body with `undefined` (which TanStack Query rejects as an error) and parses a body
 * that happens to be JSON; a log is text either way.
 *
 * A 404 is an empty log, not a failure: the job service answers 404 for `task_info/<id>/stdout|stderr` while the
 * log file does not exist, which is every job that has not written to that stream yet (queued, just started, or
 * one with no error output). A job id that does not exist is reported by the status query beside it; every other
 * status stays an error with its real message.
 */
async function fetchJobOutputText(url: string): Promise<string> {
  try {
    const output = await apiGet<unknown>(url);
    if (typeof output === "string") return output;
    return output === undefined ? "" : JSON.stringify(output);
  } catch (error) {
    if (error instanceof ApiCallError && error.status === 404) return "";
    throw error;
  }
}

/** The task as the job list shows it. Polls every 5 s while its status is active (`activeJobStatuses`), backs off after failed polls, and stops at a terminal status. */
export function useJobDetail(jobId: string | null) {
  return useApiQuery<JobListItem>({
    queryKey: ["job-detail", jobId],
    queryFn: () =>
      apiGet<JobListItem>(jobApiUrl(jobId ?? "")),
    enabled: !!jobId,
    staleTime: 0,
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
