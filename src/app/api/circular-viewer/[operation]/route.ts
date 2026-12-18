import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/auth/server/session";
import {
  isCircularViewerOperation,
  isSpecialtyPresetId,
  type CircularViewerOperation,
} from "@/lib/circular-viewer/contract";
import {
  customTrackFilter,
  featurePresetFilters,
  parseCustomQuery,
  parseGenomeQuery,
  parseTrackQuery,
  readContigs,
  readFeatureTrack,
  readGc,
  readSpecialtyTrack,
  specialtyProperties,
} from "@/lib/circular-viewer/server";
import type { ServerDataRepository } from "@/lib/data-api/repository";
import {
  dataApiErrorResponse,
  dataApiNotConfiguredMessage,
} from "@/lib/data-api/route-errors";
import { rateLimitedResponse } from "@/lib/data-api/route-guards";
import { resolveServerDataRepository } from "@/lib/data-api/server-policy";
import { isE2eMockEnabled } from "@/lib/env";

/** Same-origin boundary for the Circular Viewer; whole-genome track reads and GC over whole sequences fit neither the gateway's 200-row page nor its generic validation. */

/** Per client IP per minute; `gc` reads every sequence whole, so it gets the least. */
const rateLimits: Record<CircularViewerOperation, number> = {
  contigs: 60,
  track: 120,
  custom: 30,
  gc: 20,
};

async function dataRepository(): Promise<ServerDataRepository> {
  const { repository } = await resolveServerDataRepository({
    readScope: "query",
    notConfigured: {
      message: dataApiNotConfiguredMessage,
      log: "Circular Viewer route is not configured: set NEXT_PUBLIC_DATA_API.",
    },
  });
  return repository;
}

async function readOperation(
  operation: CircularViewerOperation,
  request: NextRequest,
): Promise<unknown> {
  const params = request.nextUrl.searchParams;
  switch (operation) {
    case "contigs": {
      const { genomeId } = parseGenomeQuery(params);
      return readContigs(await dataRepository(), genomeId, request.signal);
    }
    case "track": {
      const { genomeId, preset } = parseTrackQuery(params);
      const repository = await dataRepository();
      return isSpecialtyPresetId(preset)
        ? readSpecialtyTrack(repository, genomeId, specialtyProperties[preset], request.signal)
        : readFeatureTrack(repository, genomeId, featurePresetFilters[preset], request.signal);
    }
    case "custom": {
      const { genomeId, ...query } = parseCustomQuery(params);
      return readFeatureTrack(
        await dataRepository(),
        genomeId,
        customTrackFilter(query),
        request.signal,
      );
    }
    case "gc": {
      const { genomeId } = parseGenomeQuery(params);
      return readGc(await dataRepository(), genomeId, request.signal);
    }
  }
}

async function answer(
  request: NextRequest,
  context: { params: Promise<{ operation: string }> },
): Promise<NextResponse> {
  const { operation } = await context.params;
  if (!isCircularViewerOperation(operation)) {
    return NextResponse.json(
      { error: `Unsupported circular viewer operation: ${operation}`, code: "not_found" },
      { status: 404 },
    );
  }
  const blocked = rateLimitedResponse(request, {
    scope: "circular-viewer",
    bucket: operation,
    max: rateLimits[operation],
    windowMs: 60_000,
    message: "Too many Circular Viewer requests. Please try again shortly.",
  });
  if (blocked) return blocked;
  try {
    const data = await readOperation(operation, request);
    const publicCache =
      !isE2eMockEnabled() && !(await readSession());
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": publicCache
          ? "public, max-age=300, s-maxage=3600"
          : "private, no-store",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    return dataApiErrorResponse(error);
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ operation: string }> },
): Promise<NextResponse> {
  const response = await answer(request, context);
  if (!response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "Cookie");
  }
  return response;
}
