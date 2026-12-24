import { useApiQuery } from "@/lib/api/hooks";
import { apiGet, apiGetText } from "@/lib/api/client";
import { ApiCallError } from "@/lib/api/types";
import { errorBackoffPollInterval } from "@/lib/api/poll-backoff";
import type { JobListItem } from "@/types/workspace";
import { activeJobStatuses } from "@/lib/jobs/constants";
import { terminalJobStatuses } from "@/lib/jobs/status-groups";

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
 * Read as text, never parsed, so a JSON-bodied log keeps its exact spelling and line numbers. A 404 is an
 * empty log, because the service answers 404 until the job writes to that stream (a missing job surfaces
 * through the status query); other statuses stay errors.
 */
async function fetchJobOutputText(
  url: string,
  signal: AbortSignal,
): Promise<string> {
  try {
    return await apiGetText(url, { signal });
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
      return status && terminalJobStatuses.includes(status) ? Infinity : 0;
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
    queryFn: ({ signal }) =>
      fetchJobOutputText(`${jobApiUrl(jobId ?? "")}/${outputType}`, signal),
    enabled: !!jobId && enabled,
    staleTime: 60_000,
    refetchInterval:
      live && enabled
        ? (query) => errorBackoffPollInterval(query) ?? livePollIntervalMs
        : false,
    refetchIntervalInBackground: false,
  });
}
