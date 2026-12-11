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

interface FeatureGroupBody {
  feature_group_path?: unknown;
}

const featureGroupSelectFields = [
  "feature_id",
  "patric_id",
  "product",
  "feature_type",
  "genome_id",
] as const;

export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body = (await request.json()) as FeatureGroupBody;
  const featureGroupPath: string =
    typeof body.feature_group_path === "string" ? body.feature_group_path : "";

  if (!featureGroupPath || typeof featureGroupPath !== "string" || featureGroupPath.trim() === "") {
    return NextResponse.json({ results: [] });
  }

  // The path is encoded but FeatureGroup() itself must not be.
  const encodedPath = encodeURIComponent(featureGroupPath.trim());

  const queryString = `?in(feature_id,FeatureGroup(${encodedPath}))&select(${featureGroupSelectFields.join(",")})&limit(1000,0)`;
  const url = `${getRequiredEnv("BVBRC_WEBSITE_API_URL")}/genome_feature/${queryString}`;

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
    console.error("Feature group lookup error:", response.status, errorText);
    return NextResponse.json(
      {
        error: `BV-BRC feature lookup failed: ${String(response.status)} ${response.statusText}`,
      },
      { status: response.status },
    );
  }

  // The budget also covers the body, so a stall surfaces here, not in fetchUpstream.
  let data: unknown[] | { items?: unknown[] };
  try {
    data = (await response.json()) as unknown[] | { items?: unknown[] };
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.dataApi);
  }
  const results = Array.isArray(data) ? data : data.items ?? [];

  return NextResponse.json({ results });
});
