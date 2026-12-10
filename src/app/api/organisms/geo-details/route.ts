import { NextResponse } from "next/server";

import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import {
  fetchOrganismGeoDetails,
  type GeoDetailsView,
} from "@/lib/services/organisms/geo-distribution";
import type { GenomeScope } from "@/lib/services/organisms/genome-scope";

const cacheControlHeader = "public, max-age=300, s-maxage=3600";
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
    return {
      ...(fieldRql ? { fieldRql } : {}),
      ...(keywordRql ? { keywordRql } : {}),
    };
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
    return NextResponse.json(details, {
      headers: { "Cache-Control": cacheControlHeader },
    });
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.dataApi);
  }
}
