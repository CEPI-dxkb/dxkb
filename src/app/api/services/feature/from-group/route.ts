import { NextRequest, NextResponse } from "next/server";
import { dataApiRowsResponse } from "@/lib/api/data-api-rows";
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

  return dataApiRowsResponse(url, token, "feature lookup");
});
