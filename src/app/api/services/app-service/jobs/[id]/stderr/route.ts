import { NextRequest } from "next/server";
import { withAuth } from "@/lib/auth/server/route";
import { createAppService } from "@/lib/app-service";
import { logTextResponse } from "../log-etag";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const GET = withAuth<RouteParams>(
  async (request: NextRequest, { token, params }) => {
    const { id: jobId } = await params;

    const appService = createAppService(token);
    const output = await appService.fetchJobOutput({
      job_id: jobId,
      output_type: "stderr",
    });

    return logTextResponse(request, output);
  },
);
