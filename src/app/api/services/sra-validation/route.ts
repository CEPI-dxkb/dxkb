import { NextRequest, NextResponse } from "next/server";
import { getRequiredEnv } from "@/lib/env";
import { withErrorHandling } from "@/lib/auth/server/errors";
import {
  fetchUpstream,
  UpstreamError,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";

/**
 * A spent budget: `fetchUpstream` wraps one that ended the wait for headers
 * (the `TimeoutError` rides on `cause`), while one that ended the body read
 * arrives raw. Matched by name, not `instanceof`: an abort's DOMException can
 * come from another realm (jsdom).
 */
function isBudgetTimeout(error: unknown): boolean {
  const reason = error instanceof UpstreamError ? error.cause : error;
  return (
    typeof reason === "object" &&
    reason !== null &&
    "name" in reason &&
    reason.name === "TimeoutError"
  );
}

export const GET = withErrorHandling(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const accession = searchParams.get("accession");

  if (!accession) {
    return NextResponse.json(
      { error: "accession parameter is required" },
      { status: 400 },
    );
  }

  if (!accession.match(/^[a-z]{3}[0-9]+$/i)) {
    return NextResponse.json(
      { error: "Invalid accession format. Expected format: 3 letters followed by numbers (e.g., SRR123456)" },
      { status: 400 },
    );
  }

  try {
    const url = `${getRequiredEnv("SRA_VALIDATION_URL")}?retmax=10&db=sra&id=${accession}`;
    const response = await fetchUpstream(
      url,
      { method: "GET", headers: { Accept: "text/xml" } },
      {
        service: upstreamServices.ncbiSra,
        timeoutMs: upstreamTimeoutMs.ncbiSra,
      },
    );

    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        return NextResponse.json(
          { error: `Accession ${accession} is not valid` },
          { status: 400 },
        );
      }
      return upstreamFailureResponse(
        await upstreamResponseError(response, upstreamServices.ncbiSra),
        upstreamServices.ncbiSra,
      );
    }

    const xmlText = await response.text();
    return NextResponse.json({ success: true, xml: xmlText });
  } catch (error) {
    // Only a spent budget keeps the client's own "timeout" status; the form then accepts the accession unverified.
    if (isBudgetTimeout(error)) {
      return NextResponse.json({ success: true, timeout: true, accession });
    }
    return upstreamFailureResponse(error, upstreamServices.ncbiSra);
  }
});
