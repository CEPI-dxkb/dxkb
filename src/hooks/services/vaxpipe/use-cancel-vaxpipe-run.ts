import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiCallError } from "@/lib/api/types";
import { formatPrefixedErrorMessage } from "@/lib/utils";
import { cancelVaxpipeRun } from "@/lib/vaxpipe/client";
import type { VaxpipeCancelResult } from "@/lib/vaxpipe/gowe-types";

import { vaxpipeRunKey } from "./use-vaxpipe-run";
import { vaxpipeRunsKey } from "./use-vaxpipe-runs";

function refreshAfterCancel(queryClient: QueryClient, id: string) {
  toast.success(`Cancel requested for run ${id}`);
  void queryClient.invalidateQueries({ queryKey: vaxpipeRunKey(id) });
  void queryClient.invalidateQueries({ queryKey: vaxpipeRunsKey });
}

function reportCancelFailure(
  queryClient: QueryClient,
  id: string,
  error: unknown,
) {
  toast.error(formatPrefixedErrorMessage("Could not cancel the run", error));
  // GoWe answers 409 once the run is no longer PENDING or RUNNING: it finished first, so the page is stale.
  if (error instanceof ApiCallError && error.status === 409) {
    void queryClient.invalidateQueries({ queryKey: vaxpipeRunKey(id) });
    void queryClient.invalidateQueries({ queryKey: vaxpipeRunsKey });
  }
}

/** Cancels the run and refreshes its page and the runs list. */
export function useCancelVaxpipeRun(id: string) {
  const queryClient = useQueryClient();

  return useMutation<VaxpipeCancelResult>({
    mutationFn: () => cancelVaxpipeRun(id),
    onSuccess: () => {
      refreshAfterCancel(queryClient, id);
    },
    onError: (error) => {
      reportCancelFailure(queryClient, id, error);
    },
  });
}

/** `useCancelVaxpipeRun` for a list: the run to cancel is the variable, so one hook cancels any row. */
export function useCancelVaxpipeRunById() {
  const queryClient = useQueryClient();

  return useMutation<VaxpipeCancelResult, unknown, string>({
    mutationFn: (id) => cancelVaxpipeRun(id),
    onSuccess: (_result, id) => {
      refreshAfterCancel(queryClient, id);
    },
    onError: (error, id) => {
      reportCancelFailure(queryClient, id, error);
    },
  });
}
