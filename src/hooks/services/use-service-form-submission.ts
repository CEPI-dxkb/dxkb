"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { jobPageHref } from "@/lib/jobs/formatting";
import { refreshJobsAfterSubmit } from "@/lib/jobs/recent-submit";
import type { ServiceExternalSubmission } from "@/lib/services/service-definition";
import { serviceDisplayName } from "@/lib/services/service-names";
import { submitServiceJob } from "@/lib/services/service-utils";
import { formatUserFacingErrorMessage } from "@/lib/utils";

/** The job a successful submit queued, as the job service answered it. */
export interface SubmittedJob {
  id: string;
}

/**
 * Runs after a successful submit with the queued job; `undefined` in the unexpected case that the job service
 * answered without a job id. A callback that ignores the job (a form reset) stays assignable.
 */
export type ServiceSubmitSuccessHandler = (
  job: SubmittedJob | undefined,
) => void;

interface UseServiceFormSubmissionOptions {
  /** The backend app id; the toast names it with `serviceDisplayName`. */
  serviceName: string;
  /** Set for a service that does not run on the BV-BRC AppService. */
  externalSubmission?: ServiceExternalSubmission;
  onSuccess?: ServiceSubmitSuccessHandler;
}

/** First element of every service-submit mutation key, so `<ServiceSubmitError>` finds the submission by prefix. */
export const serviceSubmitMutationKey = "service-submit";

export interface ServiceSubmitError {
  title: string;
  message: string;
  /** The job service never answered (504), so the job may still have been queued. */
  mayHaveBeenQueued: boolean;
}

export function describeServiceSubmitError(error: unknown): ServiceSubmitError {
  const mayHaveBeenQueued =
    typeof error === "object" &&
    error !== null &&
    (error as { status?: unknown }).status === 504;
  return {
    title: mayHaveBeenQueued
      ? "The job service did not respond"
      : "Submission failed",
    message: formatUserFacingErrorMessage(error, "Failed to submit job"),
    mayHaveBeenQueued,
  };
}

export function useServiceFormSubmission(
  options: UseServiceFormSubmissionOptions,
): {
  submit: (params: Record<string, unknown>) => Promise<void>;
  isSubmitting: boolean;
} {
  const { serviceName, externalSubmission, onSuccess } = options;
  const router = useRouter();
  const queryClient = useQueryClient();

  const submitMutation = useMutation({
    mutationKey: [serviceSubmitMutationKey, serviceName],
    mutationFn: async (params: Record<string, unknown>) => {
      const result = externalSubmission
        ? await externalSubmission.submit(params)
        : await submitServiceJob(serviceName, params);
      if (!result.success) {
        throw Object.assign(new Error(result.error || "Failed to submit job"), {
          status: result.status,
        });
      }
      return result;
    },
    onSuccess: (result, params) => {
      const displayName = serviceDisplayName(serviceName, params);
      const jobId = result.job?.[0]?.id;
      const viewRun = externalSubmission?.viewRun;
      toast.success(`${displayName} job submitted successfully!`, {
        description: jobId
          ? `${externalSubmission?.idLabel ?? "Job ID"}: ${jobId}`
          : "Job submitted successfully",
        closeButton: true,
        // An external run is not a BV-BRC job: the Jobs page would not show it,
        // so it links to the service's own run page when it has one.
        ...(jobId &&
          !externalSubmission && {
            action: {
              label: "View Job",
              onClick: () => {
                router.push(jobPageHref(jobId));
              },
            },
          }),
      });
      if (externalSubmission) externalSubmission.refreshAfterSubmit?.(queryClient);
      else refreshJobsAfterSubmit(queryClient);
      onSuccess?.(jobId ? { id: jobId } : undefined);
      // An external run has no Jobs row to land on, so the user is taken to the
      // service's own run page for the id the submit answered with. The toast
      // stays on screen across the navigation as the confirmation.
      if (jobId && viewRun) router.push(viewRun.href(jobId));
    },
    onError: (error, params) => {
      console.error(
        `Failed to submit ${serviceDisplayName(serviceName, params)} job:`,
        error,
      );
      const { title, message, mayHaveBeenQueued } =
        describeServiceSubmitError(error);
      // 504: the job may still have been queued; keep the error on screen and watch for it.
      if (mayHaveBeenQueued) {
        if (!externalSubmission) refreshJobsAfterSubmit(queryClient);
        toast.error(title, {
          description: message,
          closeButton: true,
          duration: Infinity,
          ...(!externalSubmission && {
            action: { label: "View Jobs", onClick: () => { router.push("/jobs"); } },
          }),
        });
        return;
      }
      toast.error(title, { description: message, closeButton: true });
    },
  });

  const submit = async (params: Record<string, unknown>) => {
    await submitMutation.mutateAsync(params).catch(() => { /* handled by onError */ });
  };

  return {
    submit,
    isSubmitting: submitMutation.isPending,
  };
}
