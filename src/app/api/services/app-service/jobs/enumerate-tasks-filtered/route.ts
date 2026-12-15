import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAppService } from "@/lib/app-service";
import { withAuth } from "@/lib/auth/server/route";
import {
  jobStatusGroups,
  rawStatusesFor,
  readCapRefusal,
} from "@/lib/jobs/status-groups";
import type { JobListItem } from "@/types/workspace";

/**
 * Top-level fields returned by BV-BRC `enumerate_tasks_filtered` that the jobs
 * list UI never reads (full task metadata is fetched on `/jobs/[id]`).
 */
const omittedJobListFields = new Set([
  "app_spec",
  "hostname",
  "parent_id",
  "req_policy_data",
  "req_is_control_task",
  "last_checked_time",
  "stdout_shock_node",
  "stderr_shock_node",
]);

function trimJobParameters(
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  const trimmed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parameters)) {
    // Scheduler/internal keys (e.g. `_preflight`) are never used by the jobs list or service rerun forms.
    if (key.startsWith("_")) continue;
    trimmed[key] = value;
  }
  return trimmed;
}

function trimJobListItem(job: JobListItem): JobListItem {
  const record = job as unknown as Record<string, unknown>;
  const trimmed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (omittedJobListFields.has(key)) continue;
    if (
      key === "parameters" &&
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value)
    ) {
      trimmed[key] = trimJobParameters(value as Record<string, unknown>);
      continue;
    }
    trimmed[key] = value;
  }
  return trimmed as unknown as JobListItem;
}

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
    jobs: result.jobs.map(trimJobListItem),
    totalTasks: result.totalTasks,
  });
});
