import { NextRequest, NextResponse } from "next/server";
import { createAppService } from "@/lib/app-service";
import { withAuth } from "@/lib/auth/server/route";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** The task as the job list shows it (status, parameters, times), for the live job page to poll. */
export const GET = withAuth<RouteParams>(
  async (_request: NextRequest, { token, params }) => {
    const { id: jobId } = await params;

    if (!jobId) {
      return NextResponse.json(
        { error: "Job ID is required" },
        { status: 400 },
      );
    }

    const appService = createAppService(token);

    const task = await appService.queryTask(jobId);

    return NextResponse.json(task);
  },
);
