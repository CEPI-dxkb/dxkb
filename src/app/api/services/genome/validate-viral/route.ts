import { NextRequest, NextResponse } from "next/server";
import {
  fetchUpstream,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { withAuth } from "@/lib/auth/server/route";
import { getRequiredEnv } from "@/lib/env";
import type { ViralGenomeValidationResult } from "@/lib/services/genome";
import { buildGenomeInClause } from "../utils";

interface ValidateViralBody {
  genome_ids?: unknown;
}

export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body = (await request.json()) as ValidateViralBody;
  const genomeIds: string[] = Array.isArray(body.genome_ids)
    ? (body.genome_ids as string[])
    : [];

  if (genomeIds.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const inClause = buildGenomeInClause(genomeIds);

  if (!inClause) {
    return NextResponse.json({ results: [] });
  }

  const queryString = `?in(genome_id,(${inClause}))&select(genome_id,superkingdom,genome_length,contigs)&limit(${String(Math.min(genomeIds.length, 5000))})`;
  const url = `${getRequiredEnv("NEXT_PUBLIC_DATA_API")}/genome/${queryString}`;

  const response = await fetchUpstream(
    url,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: token,
      },
    },
    { service: upstreamServices.dataApi, timeoutMs: upstreamTimeoutMs.dataApi },
  );

  if (!response.ok) {
    // An outage keeps its 502/503/504 wording; a 4xx keeps this route's own message.
    if (response.status >= 500) {
      throw await upstreamResponseError(response, upstreamServices.dataApi);
    }
    // A stalled error body is still under the budget: keep this route's own 4xx answer.
    const errorText = await response.text().catch(() => "");
    console.error("Genome validation error:", response.status, errorText);
    return NextResponse.json(
      {
        error: `BV-BRC genome validation failed: ${String(response.status)} ${response.statusText}`,
      },
      { status: response.status },
    );
  }

  // The budget also covers the body, so a stall surfaces here, not in fetchUpstream.
  let data:
    | ViralGenomeValidationResult[]
    | { items?: ViralGenomeValidationResult[] };
  try {
    data = (await response.json()) as
      | ViralGenomeValidationResult[]
      | { items?: ViralGenomeValidationResult[] };
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.dataApi);
  }
  const results: ViralGenomeValidationResult[] = Array.isArray(data) ? data : data.items ?? [];

  return NextResponse.json({ results });
});

