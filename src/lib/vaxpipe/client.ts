import { apiCall, apiGet } from "@/lib/api/client";
import {
  postServiceSubmission,
  type ServiceSubmitResult,
} from "@/lib/services/service-utils";
import { encodePathSegment } from "@/lib/url";

import type { ResultsManifest } from "./results/types";
import type {
  VaxpipeCancelResult,
  VaxpipeRunListItem,
  VaxpipeRunSnapshot,
  VaxpipeTaskLog,
} from "./gowe-types";

const submissionsPath = "/api/vaxpipe/submissions";

/** The query key of the signed-in user's runs list, which the runs page and the Jobs page both read. */
export const vaxpipeRunsKey = ["vaxpipe", "runs"] as const;

/** The page that follows a run, for the id GoWe gave it. */
export function vaxpipeRunHref(id: string): string {
  return `/services/vaxpipe/runs/${encodePathSegment(id)}`;
}

/** Submits a Vaxpipe run to GoWe through the app's own route; the answer's job id is the GoWe submission id. */
export function submitVaxpipeRun(
  params: Record<string, unknown>,
): Promise<ServiceSubmitResult> {
  return postServiceSubmission(submissionsPath, params);
}

/**
 * The reads below throw an `ApiCallError` for a non-2xx answer, carrying the
 * route's own status and message (GoWe's words, or "… did not respond"), so a
 * caller shows the real reason and can branch on the status.
 */

/** The run page's model: the run, its progress and its step tree. */
export function fetchVaxpipeRun(
  id: string,
  signal?: AbortSignal,
): Promise<VaxpipeRunSnapshot> {
  return apiGet<VaxpipeRunSnapshot>(
    `${submissionsPath}/${encodePathSegment(id)}`,
    undefined,
    { signal },
  );
}

/** The signed-in user's runs, newest first; `hasMore` says the list is cut short. */
export function fetchVaxpipeRuns(
  signal?: AbortSignal,
): Promise<{ runs: VaxpipeRunListItem[]; hasMore: boolean }> {
  return apiGet<{ runs: VaxpipeRunListItem[]; hasMore: boolean }>(
    submissionsPath,
    undefined,
    { signal },
  );
}

/** Where the run's result files are in the workspace, or why they cannot be read (`problems`); never the raw GoWe outputs. */
export function fetchVaxpipeResultsManifest(
  id: string,
  signal?: AbortSignal,
): Promise<ResultsManifest> {
  return apiGet<ResultsManifest>(
    `${submissionsPath}/${encodePathSegment(id)}/results`,
    undefined,
    { signal },
  );
}

/** One task's logs; `submissionId` is the submission that owns the task (the child's for a sub-workflow step), not always the run's. */
export function fetchVaxpipeTaskLog(
  submissionId: string,
  taskId: string,
  signal?: AbortSignal,
): Promise<VaxpipeTaskLog> {
  return apiGet<VaxpipeTaskLog>(
    `${submissionsPath}/${encodePathSegment(submissionId)}/tasks/${encodePathSegment(taskId)}/logs`,
    undefined,
    { signal },
  );
}

/** Asks GoWe to cancel a run; a 409 means it already finished. */
export function cancelVaxpipeRun(id: string): Promise<VaxpipeCancelResult> {
  return apiCall<VaxpipeCancelResult>(
    `${submissionsPath}/${encodePathSegment(id)}/cancel`,
    undefined,
  );
}
