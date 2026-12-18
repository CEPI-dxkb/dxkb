import { NextRequest, NextResponse } from "next/server";
import { createAppService } from "@/lib/app-service";
import { computeWeakEtag, maybeNotModified } from "@/lib/api/http-etag";
import { withAuth } from "@/lib/auth/server/route";

const logCacheControl = "private, no-cache";

interface RouteParams {
  params: Promise<{ id: string }>;
}

function logTextResponse(request: NextRequest, output: string): NextResponse {
  const headers = new Headers({
    "Content-Type": "text/plain",
    "Cache-Control": logCacheControl,
  });
  return (
    maybeNotModified(request, headers, computeWeakEtag(output)) ??
    new NextResponse(output, { headers })
  );
}

export function jobLogRoute(outputType: "stdout" | "stderr") {
  return withAuth<RouteParams>(
    async (request: NextRequest, { token, params }) => {
      const { id: jobId } = await params;

      const output = await createAppService(token).fetchJobOutput({
        job_id: jobId,
        output_type: outputType,
      });

      return logTextResponse(request, output);
    },
  );
}
