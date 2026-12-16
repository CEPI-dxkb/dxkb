import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { errorResponse } from "@/lib/auth/server/errors";
import { withAuth } from "@/lib/auth/server/route";
import { goweCall, goweFailure } from "@/lib/vaxpipe/gowe-http";
import { asRecord } from "@/lib/vaxpipe/gowe-types";
import { isValidSubmissionId } from "@/lib/vaxpipe/ids";
import { buildResultsManifest } from "@/lib/vaxpipe/results/manifest";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Per design method, which delivered workspace files hold its results, or `problems` saying why
 * not. The raw `outputs` (about 1 MB) and any `file://` location never reach the browser, which
 * reads files through the workspace routes, so GoWe's file download (no per-submission ownership
 * check) is never exposed.
 */
export const GET = withAuth<RouteParams>(async (request, { token, params }) => {
  const { id } = await params;
  if (!isValidSubmissionId(id)) {
    return errorResponse({ message: "Invalid submission id", code: "validation" });
  }

  try {
    const submission = await goweCall(
      token,
      `/submissions/${encodeURIComponent(id)}`,
      { signal: request.signal },
    );
    // A manifest of "no submission" would read as a run with problems, when
    // the fault is GoWe's answer, so this fails the request instead.
    if (!asRecord(submission.data)) {
      throw goweFailure("answered with a submission that is not an object.");
    }
    return NextResponse.json(buildResultsManifest(submission.data), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Vaxpipe results manifest read failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});
