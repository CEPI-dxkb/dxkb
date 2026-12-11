import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const logCacheControl = "private, no-cache";

export function weakLogEtag(body: string): string {
  const digest = createHash("sha256")
    .update(body)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
  return `W/"${digest}"`;
}

function stripWeakPrefix(tag: string): string {
  return tag.startsWith("W/") ? tag.slice(2) : tag;
}

/**
 * RFC 9110 §13.1.2 `If-None-Match` evaluation using weak comparison.
 */
export function matchesIfNoneMatch(
  header: string | null,
  etag: string,
): boolean {
  if (!header) return false;
  const trimmed = header.trim();
  if (trimmed === "*") return true;

  const targetOpaque = stripWeakPrefix(etag);
  let index = 0;
  while (index < trimmed.length) {
    while (
      index < trimmed.length &&
      (trimmed[index] === " " ||
        trimmed[index] === "\t" ||
        trimmed[index] === ",")
    ) {
      index += 1;
    }
    if (index >= trimmed.length) break;

    let end = index;
    let inQuotes = false;
    while (end < trimmed.length) {
      const ch = trimmed[end];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === "," && !inQuotes) break;
      end += 1;
    }

    const candidate = trimmed.slice(index, end).trim();
    if (candidate === "*" || stripWeakPrefix(candidate) === targetOpaque) {
      return true;
    }
    index = end + 1;
  }

  return false;
}

export function logTextResponse(
  request: NextRequest,
  output: string,
): NextResponse {
  const etag = weakLogEtag(output);
  if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": logCacheControl,
      },
    });
  }

  return new NextResponse(output, {
    headers: {
      "Content-Type": "text/plain",
      ETag: etag,
      "Cache-Control": logCacheControl,
    },
  });
}
