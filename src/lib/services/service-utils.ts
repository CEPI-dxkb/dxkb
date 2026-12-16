import { apiCall } from "@/lib/api/client";
import { ApiCallError } from "@/lib/api/types";
import { formatUserFacingErrorMessage } from "@/lib/utils";

export interface SubmitJobEntry {
  id: string;
  app?: string;
  status?: string;
  submit_time?: string;
}

export interface ServiceSubmitResult {
  success: boolean;
  job?: [SubmitJobEntry];
  error?: string;
  details?: unknown;
  /**
   * HTTP status of a failed submit; 504 means the job service never answered.
   */
  status?: number;
}

/** POSTs a submission to one of the app's submit routes and folds its answer or failure into a `ServiceSubmitResult`. */
export async function postServiceSubmission(
  url: string,
  body: unknown,
): Promise<ServiceSubmitResult> {
  try {
    const result = await apiCall<{ job?: [SubmitJobEntry] }>(url, body);
    return { success: true, job: result.job };
  } catch (error) {
    if (error instanceof ApiCallError) {
      return {
        success: false,
        error: error.message,
        details: error.details,
        status: error.status,
      };
    }
    return {
      success: false,
      error: formatUserFacingErrorMessage(error, "Failed to submit service job"),
    };
  }
}

export function submitServiceJob(
  appName: string,
  appParams: Record<string, unknown>,
): Promise<ServiceSubmitResult> {
  return postServiceSubmission("/api/services/app-service/submit", {
    app_name: appName,
    app_params: appParams,
  });
}
