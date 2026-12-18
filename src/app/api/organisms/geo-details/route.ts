import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { validateRql } from "@/lib/data-api";
import { DataApiValidationError } from "@/lib/data-api/resources";
import { isE2eMockEnabled } from "@/lib/env";
import {
  fetchOrganismGeoDetails,
  type GeoDetailsView,
} from "@/lib/services/organisms/geo-distribution";
import type { GenomeScope } from "@/lib/services/organisms/genome-scope";

const cacheControlHeader = "public, max-age=300, s-maxage=3600";
const noStoreCacheControlHeader = "private, no-store";
const validViews = new Set<GeoDetailsView>(["all", "world", "us", "state"]);

function badRequest(message: string) {
  return NextResponse.json(
    { error: message, code: "bad_request" },
    { status: 400 },
  );
}

function parseScope(params: URLSearchParams): GenomeScope | { error: string } {
  const rawTaxonId = params.get("taxonId");
  const fieldRql = params.get("fieldRql")?.trim() || undefined;
  const keywordRql = params.get("keywordRql")?.trim() || undefined;
  const hasQueryScope = Boolean(fieldRql || keywordRql);

  if (rawTaxonId !== null && rawTaxonId.trim() !== "") {
    if (hasQueryScope) {
      return { error: "Specify either taxonId or query RQL parameters, not both." };
    }
    if (!/^\d+$/.test(rawTaxonId.trim())) {
      return { error: "Invalid taxonId parameter: expected a positive integer." };
    }
    const taxonId = Number(rawTaxonId.trim());
    if (!Number.isSafeInteger(taxonId) || taxonId <= 0) {
      return { error: "Invalid taxonId parameter: expected a positive integer." };
    }
    return taxonId;
  }

  if (hasQueryScope) {
    try {
      const validatedFieldRql = fieldRql
        ? validateRql("genome", fieldRql)
        : undefined;
      const validatedKeywordRql = keywordRql
        ? validateRql("genome", keywordRql)
        : undefined;
      return {
        ...(validatedFieldRql ? { fieldRql: validatedFieldRql } : {}),
        ...(validatedKeywordRql ? { keywordRql: validatedKeywordRql } : {}),
      };
    } catch (error) {
      if (error instanceof DataApiValidationError) {
        return { error: error.message };
      }
      throw error;
    }
  }

  return { error: "Missing required scope parameter: provide taxonId, fieldRql, or keywordRql." };
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const scope = parseScope(searchParams);
  if (typeof scope === "object" && "error" in scope) {
    return badRequest(scope.error);
  }

  const rawView = searchParams.get("view") ?? "all";
  if (!validViews.has(rawView as GeoDetailsView)) {
    return badRequest("Invalid view parameter: expected all, world, us, or state.");
  }
  const view = rawView as GeoDetailsView;

  try {
    const details = await fetchOrganismGeoDetails(scope, view, {
      signal: request.signal,
    });
    const cacheControl =
      details.countyError || isE2eMockEnabled()
        ? noStoreCacheControlHeader
        : cacheControlHeader;
    return NextResponse.json(details, {
      headers: { "Cache-Control": cacheControl },
    });
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.dataApi);
  }
}
