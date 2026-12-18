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

    const appService = createAppService(token);

    const task = await appService.queryTask(jobId);

    return NextResponse.json(task);
  },
);
