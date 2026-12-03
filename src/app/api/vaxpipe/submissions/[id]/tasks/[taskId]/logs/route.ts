import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { errorResponse } from "@/lib/auth/server/errors";
import { withAuth } from "@/lib/auth/server/route";
import { capLogTail } from "@/lib/vaxpipe/format";
import { goweCall, goweFailure } from "@/lib/vaxpipe/gowe-http";
import {
  asNumber,
  asRecord,
  asString,
  type VaxpipeTaskLog,
} from "@/lib/vaxpipe/gowe-types";
import { isValidSubmissionId, isValidTaskId } from "@/lib/vaxpipe/ids";

interface RouteParams {
  params: Promise<{ id: string; taskId: string }>;
}

/** GoWe caps nothing, and a failed relax can print megabytes; the end is where the failure is. */
const maxLogChars = 200_000;

function stream(value: unknown): { text: string; truncated: boolean } {
  return capLogTail(typeof value === "string" ? value : "", maxLogChars);
}

/**
 * One task's logs. `[id]` is the submission that owns the task: GoWe answers
 * 404 for a sub-workflow's task asked under the parent run's id, so the run
 * page sends the child's id (`VaxpipeStepNode.ownerSubmissionId`).
 */
export const GET = withAuth<RouteParams>(async (request, { token, params }) => {
  const { id, taskId } = await params;
  if (!isValidSubmissionId(id)) {
    return errorResponse({ message: "Invalid submission id", code: "validation" });
  }
  if (!isValidTaskId(taskId)) {
    return errorResponse({ message: "Invalid task id", code: "validation" });
  }

  try {
    const { data } = await goweCall(
      token,
      `/submissions/${encodeURIComponent(id)}/tasks/${encodeURIComponent(taskId)}/logs`,
      { signal: request.signal },
    );
    const logs = asRecord(data);
    if (!logs) {
      throw goweFailure("answered task logs that are not an object.");
    }
    const stdout = stream(logs.stdout);
    const stderr = stream(logs.stderr);
    const log: VaxpipeTaskLog = {
      taskId: asString(logs.task_id) ?? taskId,
      stepId: asString(logs.step_id),
      exitCode: asNumber(logs.exit_code),
      stdout: stdout.text,
      stderr: stderr.text,
      stdoutTruncated: stdout.truncated,
      stderrTruncated: stderr.truncated,
    };
    return NextResponse.json(log, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Vaxpipe task log read failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});
