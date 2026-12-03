import { NextRequest, NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { withAuth } from "@/lib/auth/server/route";
import { vaxpipeSubmitSchema } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import { goweCall, goweFailure, property } from "@/lib/vaxpipe/gowe-http";
import { buildRunList } from "@/lib/vaxpipe/run-list";
import { submitVaxpipeRun } from "@/lib/vaxpipe/server";

/** Pages of 100 read per list: GoWe's search also matches other users' runs (an admin sees everyone's), so the count a page can hold is not the user's. */
const maxListPages = 5;
const listPageSize = 100;

function submissionRows(data: unknown): unknown[] | null {
  const rows: unknown = Array.isArray(data)
    ? data
    : (property(data, "submissions") ?? property(data, "items"));
  return Array.isArray(rows) ? (rows as unknown[]) : null;
}

/**
 * The signed-in user's Vaxpipe runs, newest first. GoWe has no owner filter on
 * `GET /submissions`, so a page is read, merged with the next while GoWe says
 * there are more (up to `maxListPages`), and reduced by `buildRunList`;
 * `hasMore` tells the page the list is cut short. A failure on any page fails
 * the list: a shorter list would read as "you have fewer runs".
 */
export const GET = withAuth(async (request: NextRequest, { token, userId }) => {
  try {
    const rows: unknown[] = [];
    let hasMore = false;
    for (let page = 0; page < maxListPages; page += 1) {
      const { data, pagination } = await goweCall(
        token,
        `/submissions?search=vaxpipe&sort=created_at&dir=desc&limit=${String(listPageSize)}&offset=${String(page * listPageSize)}`,
        { signal: request.signal },
      );
      const pageRows = submissionRows(data);
      if (!pageRows) {
        throw goweFailure("answered a submissions list that is not a list.");
      }
      rows.push(...pageRows);
      hasMore = pageRows.length > 0 && property(pagination, "has_more") === true;
      if (!hasMore) break;
    }
    return NextResponse.json(
      { runs: buildRunList(rows, { userId }), hasMore },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Vaxpipe runs list failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});

/**
 * Submits a Vaxpipe run to the GoWe workflow server: the BV-BRC AppService has
 * no Vaxpipe app. The body is the form's parameters, checked again here with the
 * form's own schema because the browser is not trusted to have run it.
 */
export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body: unknown = await request.json().catch(() => null);
  const parsed = vaxpipeSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid Vaxpipe parameters",
        code: "validation",
      },
      { status: 400 },
    );
  }

  try {
    const submission = await submitVaxpipeRun(token, parsed.data);
    return NextResponse.json({
      success: true,
      job: [{ id: submission.id }],
      workflow_id: submission.workflowId,
    });
  } catch (error) {
    console.error("Vaxpipe submission failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});
