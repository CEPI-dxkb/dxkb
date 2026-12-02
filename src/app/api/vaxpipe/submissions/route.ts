import { NextRequest, NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { withAuth } from "@/lib/auth/server/route";
import { vaxpipeSubmitSchema } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import { submitVaxpipeRun } from "@/lib/vaxpipe/server";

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
