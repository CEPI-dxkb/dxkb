import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { errorResponse } from "@/lib/auth/server/errors";
import { withAuth } from "@/lib/auth/server/route";
import { goweCall, goweFailure } from "@/lib/vaxpipe/gowe-http";
import { asRecord } from "@/lib/vaxpipe/gowe-types";
import { isValidSubmissionId } from "@/lib/vaxpipe/ids";
import { buildRunSnapshot } from "@/lib/vaxpipe/run-progress";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * The run page's model: the submission and its timing report (with sub-workflow
 * children) read together and reduced to a `VaxpipeRunSnapshot`. Either read
 * failing fails the request, so the page never shows a half-known run; raw
 * GoWe timing (large, with host paths) never reaches the browser.
 */
export const GET = withAuth<RouteParams>(async (request, { token, params }) => {
  const { id } = await params;
  if (!isValidSubmissionId(id)) {
    return errorResponse({ message: "Invalid submission id", code: "validation" });
  }

  try {
    const path = `/submissions/${encodeURIComponent(id)}`;
    const [submission, timing] = await Promise.all([
      goweCall(token, path, { signal: request.signal }),
      goweCall(token, `${path}/timing?include_children=true`, {
        signal: request.signal,
      }),
    ]);
    if (!asRecord(submission.data)) {
      throw goweFailure("answered with a submission that is not an object.");
    }
    if (!asRecord(timing.data)) {
      throw goweFailure("answered with a timing report that is not an object.");
    }
    return NextResponse.json(buildRunSnapshot(submission.data, timing.data), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Vaxpipe run read failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});
