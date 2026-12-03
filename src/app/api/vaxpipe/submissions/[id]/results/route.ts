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
 * The results page's model: which delivered workspace files hold each design
 * method's results, or why they cannot be read (`problems`). The submission's
 * raw `outputs` (about 1 MB a run, with GoWe host paths) never reaches the
 * browser, and neither does a `file://` location: the page reads the files
 * through the existing workspace routes, so GoWe's own file download, which has
 * no per-submission ownership check, is never exposed.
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
