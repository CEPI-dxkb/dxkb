import {
  postServiceSubmission,
  type ServiceSubmitResult,
} from "@/lib/services/service-utils";

/** Submits a Vaxpipe run to GoWe through the app's own route; the answer's job id is the GoWe submission id. */
export function submitVaxpipeRun(
  params: Record<string, unknown>,
): Promise<ServiceSubmitResult> {
  return postServiceSubmission("/api/vaxpipe/submissions", params);
}
