import { NextResponse } from "next/server";

/**
 * Loopback for the GoWe workflow server (`GOWE_API_URL`): the two calls a
 * Vaxpipe submit makes, in GoWe's `{status, data, pagination}` envelope. Any
 * other GoWe path falls through to the route's fail-closed answers.
 */

const envelope = (data: unknown, pagination?: unknown) =>
  NextResponse.json({
    status: "ok",
    request_id: "e2e-gowe",
    data,
    ...(pagination === undefined ? {} : { pagination }),
  });

export function handleGoweGet(path: string): NextResponse | null {
  if (path !== "gowe/workflows") return null;
  return envelope(
    {
      workflows: [
        { id: "wf_e2e_old", name: "vaxpipe", created_at: "2026-09-01T00:00:00Z" },
        { id: "wf_e2e", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" },
      ],
    },
    { total: 2, has_more: false },
  );
}

export function handleGowePost(path: string): NextResponse | null {
  if (path !== "gowe/submissions") return null;
  return envelope({ id: "sub_e2e0001", workflow_id: "wf_e2e", state: "PENDING" });
}
