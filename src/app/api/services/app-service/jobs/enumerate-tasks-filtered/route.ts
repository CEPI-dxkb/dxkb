import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAppService } from "@/lib/app-service";
import { withAuth } from "@/lib/auth/server/route";
import {
  jobStatusGroups,
  rawStatusesFor,
  readCapRefusal,
} from "@/lib/jobs/status-groups";

const requestSchema = z.object({
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().positive().max(1000).default(200),
  include_archived: z.boolean().default(false),
  sort_field: z
    .enum(["status", "app", "submit_time", "start_time", "completed_time"])
    .optional(),
  sort_order: z.enum(["asc", "desc"]).optional(),
  app: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  /** The Status filter's groups; none (or empty) lists every status. */
  statuses: z.array(z.enum(jobStatusGroups)).max(4).optional(),
});

export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body: unknown = await request.json();
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request parameters", details: z.treeifyError(parsed.error) },
      { status: 400 },
    );
  }

  const { statuses, ...params } = parsed.data;
  const rawStatuses = rawStatusesFor(statuses ?? []);
  // Several statuses are merged from one read per status, which stops at the cap (the pager does too).
  const refusal = readCapRefusal(rawStatuses, params.offset, params.limit);
  if (refusal) {
    return NextResponse.json({ error: refusal }, { status: 400 });
  }

  const appService = createAppService(token);
  const result =
    rawStatuses.length === 0
      ? await appService.enumerateTasksFiltered(params)
      : await appService.enumerateTasksByStatuses({
          ...params,
          statuses: rawStatuses,
        });

  return NextResponse.json({
    jobs: result.jobs,
    totalTasks: result.totalTasks,
  });
});
