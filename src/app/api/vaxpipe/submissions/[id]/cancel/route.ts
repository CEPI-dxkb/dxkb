import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { errorResponse } from "@/lib/auth/server/errors";
import { withAuth } from "@/lib/auth/server/route";
import { goweCall, goweFailure } from "@/lib/vaxpipe/gowe-http";
import {
  asNumber,
  asRecord,
  asString,
  type VaxpipeCancelResult,
} from "@/lib/vaxpipe/gowe-types";
import { isValidSubmissionId } from "@/lib/vaxpipe/ids";
import { invalidateRunsListCache } from "@/lib/vaxpipe/runs-list-cache";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Cancels a run. GoWe takes a PUT; the browser sends a POST, like the Jobs
 * kill route. GoWe answers 409 unless the run is PENDING or RUNNING, and 403
 * unless the caller owns it: both keep their status and words.
 */
export const POST = withAuth<RouteParams>(
  async (request, { token, userId, params }) => {
    const { id } = await params;
    if (!isValidSubmissionId(id)) {
      return errorResponse({ message: "Invalid submission id", code: "validation" });
    }

    try {
      const { data } = await goweCall(
        token,
        `/submissions/${encodeURIComponent(id)}/cancel`,
        { method: "PUT", signal: request.signal },
      );
      const answer = asRecord(data);
      if (!answer) {
        throw goweFailure("answered a cancellation that is not an object.");
      }
      const result: VaxpipeCancelResult = {
        id: asString(answer.id) ?? id,
        state: asString(answer.state) ?? "UNKNOWN",
        stepsCancelled: asNumber(answer.steps_cancelled) ?? 0,
        tasksCancelled: asNumber(answer.tasks_cancelled) ?? 0,
      };
      invalidateRunsListCache(userId, token);
      return NextResponse.json(result, {
        headers: { "Cache-Control": "private, no-store" },
      });
    } catch (error) {
      console.error("Vaxpipe run cancellation failed:", error);
      return upstreamFailureResponse(error, upstreamServices.gowe);
    }
  },
);
