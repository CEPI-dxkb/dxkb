import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

const etagHexLength = 16;
const preservedNotModifiedHeaders = ["ETag", "Cache-Control", "Vary"] as const;

/** Computes a weak entity-tag (`W/"<16-hex>"`) from a response payload using SHA-256. */
export function computeWeakEtag(
  payload: string | Uint8Array | ArrayBuffer,
): string {
  const input =
    typeof payload === "string" || ArrayBuffer.isView(payload)
      ? payload
      : new Uint8Array(payload);
  const hash = createHash("sha256")
    .update(input)
    .digest("hex")
    .slice(0, etagHexLength);
  return `W/"${hash}"`;
}

function splitIfNoneMatch(header: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < header.length; i += 1) {
    const ch = header[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      const part = header.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const tail = header.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function opaqueTag(entityTag: string): string | null {
  const normalized = entityTag.startsWith("W/")
    ? entityTag.slice(2)
    : entityTag;
  if (
    normalized.length >= 2 &&
    normalized.startsWith('"') &&
    normalized.endsWith('"')
  ) {
    return normalized;
  }
  return null;
}

/**
 * Evaluates an `If-None-Match` header against a response `ETag` using RFC 9110
 * §13.1.2 weak comparison (supports `*`, comma-separated lists, and `W/` tags).
 */
export function matchesIfNoneMatch(
  ifNoneMatch: string | null | undefined,
  etag: string,
): boolean {
  if (!ifNoneMatch) return false;
  const target = opaqueTag(etag.trim());
  if (!target) return false;
  for (const candidate of splitIfNoneMatch(ifNoneMatch)) {
    if (candidate === "*") return true;
    if (opaqueTag(candidate) === target) return true;
  }
  return false;
}

/**
 * Sets `ETag` on `headers` and returns a `304 Not Modified` response (preserving
 * `ETag`, `Cache-Control`, and `Vary`, with an empty body) when `If-None-Match`
 * matches; returns `null` otherwise.
 */
export function maybeNotModified(
  request: Request,
  headers: Headers,
  etag: string,
): NextResponse | null {
  headers.set("ETag", etag);
  if (!matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
    return null;
  }
  const responseHeaders = new Headers();
  for (const name of preservedNotModifiedHeaders) {
    const value = headers.get(name);
    if (value !== null) responseHeaders.set(name, value);
  }
  return new NextResponse(null, { status: 304, headers: responseHeaders });
}
