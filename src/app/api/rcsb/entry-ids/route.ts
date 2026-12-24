import { NextRequest, NextResponse } from "next/server";

import { withErrorHandling } from "@/lib/auth/server/errors";
import { upstreamServices } from "@/lib/api/upstream-failure";
import { isUpstreamOutageError } from "@/lib/api/upstream-outage";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { isE2eMockEnabled } from "@/lib/env";
import {
  getRcsbEntryIdPage,
  getRcsbEntryIdVerdict,
  parseEntryIdRequest,
} from "@/lib/rcsb/entry-ids-server";

/** A failure answers the upstream's 502, 503 or 504 `{error, code}`, so a verdict is never `exists: false` without a list. */
export const GET = withErrorHandling(async (request: NextRequest) => {
  const parsed = parseEntryIdRequest(new URL(request.url).searchParams);
  if (parsed.kind === "invalid") {
    return NextResponse.json(
      { error: parsed.error, code: "validation" },
      { status: 400 },
    );
  }
  try {
    const body =
      parsed.kind === "verdict"
        ? await getRcsbEntryIdVerdict(parsed.id, { retry: parsed.retry })
        : await getRcsbEntryIdPage(parsed.prefix, parsed.page, {
            retry: parsed.retry,
          });
    return NextResponse.json(body, {
      headers: {
        // The e2e spec counts every read, which a cached answer would hide from it.
        "Cache-Control": isE2eMockEnabled()
          ? "private, no-store"
          : "public, max-age=300",
      },
    });
  } catch (error) {
    if (!isUpstreamOutageError(error, upstreamServices.rcsb)) {
      console.error("RCSB entry IDs failed:", error);
    }
    return upstreamFailureResponse(error, upstreamServices.rcsb);
  }
});
