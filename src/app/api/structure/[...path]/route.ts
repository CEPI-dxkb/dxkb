import { NextRequest, NextResponse } from "next/server";
import { computeWeakEtag, maybeNotModified } from "@/lib/api/http-etag";
import {
  fetchUpstream,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";

const structureOrigin = "https://www.bv-brc.org";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const segments = (await params).path ?? [];
  if (
    segments.length === 0 ||
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        segment.includes("/") ||
        segment.includes("\\"),
    )
  ) {
    return NextResponse.json(
      { error: "Invalid structure path" },
      { status: 400 },
    );
  }

  const upstreamSegments = [...segments];
  const fileName = upstreamSegments.at(-1);
  if (fileName?.toLowerCase().endsWith(".gz")) {
    upstreamSegments[upstreamSegments.length - 1] = fileName.slice(0, -3);
  }
  const url = `${structureOrigin}/structure/${upstreamSegments
    .map(encodeURIComponent)
    .join("/")}`;
  try {
    const response = await fetchUpstream(
      url,
      {
        cache: "force-cache",
        // Cloudflare challenges Node's default Undici user agent for these files.
        headers: { "User-Agent": "curl/8.7.1" },
        next: { revalidate: 300 },
      },
      {
        service: upstreamServices.structureFiles,
        timeoutMs: upstreamTimeoutMs.structureFiles,
        // The budget bounds only the wait for headers; the body is read to compute a weak ETag.
        streamBody: true,
      },
    );
    if (!response.ok) {
      if (response.status >= 500) {
        return upstreamFailureResponse(
          await upstreamResponseError(response, upstreamServices.structureFiles),
          upstreamServices.structureFiles,
        );
      }
      return NextResponse.json(
        {
          error: `BV-BRC structure request failed: ${String(response.status)} ${response.statusText}`,
        },
        { status: response.status },
      );
    }
    const body = new Uint8Array(await response.arrayBuffer());
    const headers = new Headers();
    headers.set(
      "Content-Type",
      response.headers.get("Content-Type") ?? "application/octet-stream",
    );
    headers.set("Cache-Control", "public, max-age=300");
    const vary = response.headers.get("Vary");
    if (vary) headers.set("Vary", vary);
    const etag = computeWeakEtag(body);
    const notModified = maybeNotModified(request, headers, etag);
    if (notModified) return notModified;
    // Fetch decodes Content-Encoding, so omit any upstream Content-Length.
    return new NextResponse(body, { status: 200, headers });
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.structureFiles);
  }
}
