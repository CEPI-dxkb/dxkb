import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth/server/session";
import { isE2eMockEnabled } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import type { ServerDataRepository } from "./repository";
import {
  dataApiErrorResponse,
  dataApiNotConfiguredMessage,
} from "./route-errors";
import { resolveServerDataRepository } from "./server-policy";

/**
 * Admission checks shared by the Data API routes, so a rate-limited or
 * oversized request is answered in one shape whichever route it hit.
 */

interface RateLimitPolicy {
  scope: string;
  /**
   * Must be allowlist-checked: a raw path segment would let a caller mint one
   * bucket per garbage value.
   */
  bucket: string;
  max: number;
  windowMs: number;
  message: string;
}

export function rateLimitedResponse(
  request: NextRequest,
  { scope, bucket, max, windowMs, message }: RateLimitPolicy,
): NextResponse | null {
  const limit = rateLimit(
    `${scope}:${clientIp(request)}:${bucket}`,
    max,
    windowMs,
  );
  if (limit.allowed) return null;
  return NextResponse.json(
    { error: message, code: "rate_limited" },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)),
      },
    },
  );
}

/** `Vary: Cookie` stays on both branches: a private response becomes shareable once the caller signs out. */
export async function anonymousCacheHeaders(
  publicValue = "public, max-age=300, s-maxage=3600",
  allowPublic = true,
): Promise<Record<string, string>> {
  const publicCache =
    allowPublic &&
    !isE2eMockEnabled() &&
    !(await readSession());
  return {
    "Cache-Control": publicCache ? publicValue : "private, no-store",
    Vary: "Cookie",
  };
}

interface DataOperationRouteSpec<Operation extends string> {
  label: string;
  unsupportedLabel?: string;
  rateLimitLabel?: string;
  scope: string;
  operations: readonly Operation[];
  rateLimits: Record<Operation, number>;
  read: (
    operation: Operation,
    request: NextRequest,
    repository: () => Promise<ServerDataRepository>,
  ) => Promise<unknown>;
}

interface OperationRouteContext {
  params: Promise<{ operation: string }>;
}

export function dataOperationRoute<Operation extends string>({
  label,
  unsupportedLabel = label.toLowerCase(),
  rateLimitLabel = label,
  scope,
  operations,
  rateLimits,
  read,
}: DataOperationRouteSpec<Operation>): (
  request: NextRequest,
  context: OperationRouteContext,
) => Promise<NextResponse> {
  const isOperation = (value: string): value is Operation =>
    (operations as readonly string[]).includes(value);

  // `readScope: "query"` keeps Next's data cache off; anonymous answers stay cacheable over HTTP.
  async function repository(): Promise<ServerDataRepository> {
    const resolved = await resolveServerDataRepository({
      readScope: "query",
      notConfigured: {
        message: dataApiNotConfiguredMessage,
        log: `${label} route is not configured: set NEXT_PUBLIC_DATA_API.`,
      },
    });
    return resolved.repository;
  }

  async function answer(
    request: NextRequest,
    context: OperationRouteContext,
  ): Promise<NextResponse> {
    const { operation } = await context.params;
    if (!isOperation(operation)) {
      return NextResponse.json(
        {
          error: `Unsupported ${unsupportedLabel} operation: ${operation}`,
          code: "not_found",
        },
        { status: 404 },
      );
    }
    const blocked = rateLimitedResponse(request, {
      scope,
      bucket: operation,
      max: rateLimits[operation],
      windowMs: 60_000,
      message: `Too many ${rateLimitLabel} requests. Please try again shortly.`,
    });
    if (blocked) return blocked;
    try {
      const data = await read(operation, request, repository);
      return NextResponse.json(data, { headers: await anonymousCacheHeaders() });
    } catch (error) {
      return dataApiErrorResponse(error);
    }
  }

  return async (request, context) => {
    const response = await answer(request, context);
    if (!response.headers.has("Cache-Control")) {
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("Vary", "Cookie");
    }
    return response;
  };
}

/**
 * One response for every oversized-body path, whether declared by
 * Content-Length or hit while streaming.
 */
export function oversizedBodyResponse(): NextResponse {
  return NextResponse.json(
    { error: "Request body is too large.", code: "invalid_request" },
    { status: 413 },
  );
}

export function declaresOversizedBody(
  request: NextRequest,
  maxBytes: number,
): boolean {
  return Number(request.headers.get("content-length") ?? 0) > maxBytes;
}

/**
 * Cancels the reader as soon as the running total exceeds `maxBytes`, so a body
 * that lies about its size is never fully consumed.
 */
export async function readCappedBody(
  request: NextRequest,
  maxBytes: number,
): Promise<string | null> {
  const stream = request.body;
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}
