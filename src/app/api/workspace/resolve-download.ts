import { NextResponse } from "next/server";
import { readAuthSession } from "@/lib/auth/server/route";
import {
  describeUpstreamFailure,
  describeUpstreamResponse,
  fetchUpstream,
  hostOf,
  UpstreamError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { statusToErrorCode } from "@/lib/api/types";
import { isWorkspaceObjectMissing } from "@/lib/services/workspace/workspace-errors";
import { getRequiredEnv } from "@/lib/env";
import { getMimeType } from "@/components/workspace/file-viewer/file-viewer-registry";

export function contentDisposition(
  disposition: "inline" | "attachment",
  filename: string,
): string {
  const asciiFallback = filename
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/["\\]/g, "_");
  const base = `${disposition}; filename="${asciiFallback}"`;

  if (asciiFallback !== filename) {
    const encoded = encodeURIComponent(filename).replace(/'/g, "%27");
    return `${base}; filename*=UTF-8''${encoded}`;
  }

  return base;
}

/**
 * Sandbox for user-uploaded bytes: no `allow-same-origin`, so the document gets an opaque origin that cannot reach app storage or cookies.
 * HTML keeps `allow-scripts` and `allow-popups` (job reports), PDF gets none (Chrome's viewer won't render under a sandbox), the rest a bare `sandbox` (SVG/XML can carry script).
 */
export function workspaceFileSandbox(contentType: string): string | null {
  if (contentType === "application/pdf") return null;
  if (contentType === "text/html") return "sandbox allow-scripts allow-popups";
  return "sandbox";
}

export function workspaceFileHeaders(
  filename: string,
  contentType: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Content-Disposition": contentDisposition("inline", filename),
    "X-Content-Type-Options": "nosniff",
  };
  const sandbox = workspaceFileSandbox(contentType);
  if (sandbox) headers["Content-Security-Policy"] = sandbox;
  return headers;
}

export interface ResolvedDownload {
  shockResponse: Response;
  filename: string;
  contentType: string;
}

export interface ResolveWorkspaceDownloadOptions {
  /**
   * When set, sends `Range: bytes=0-<rangeMaxBytes>` (requesting `rangeMaxBytes + 1` bytes)
   * so Shock bounds large files upstream instead of streaming the entire object.
   */
  rangeMaxBytes?: number;
}

/**
 * Catch-all route-handler segments arrive already decoded: do not decode again, or a literal `%2F` becomes a `/`.
 * Page params are the opposite; see `readRouteParam`.
 */
export function buildWorkspacePath(segments: string[]): string {
  return "/" + segments.join("/");
}

/** The `error.message` of a JSON-RPC envelope, or null for any other body. */
function jsonRpcErrorMessage(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } };
    const message = parsed.error?.message;
    return typeof message === "string" && message.trim()
      ? message.replace(/^_ERROR_|_ERROR_$|(?<=!)_$/g, "").trim()
      : null;
  } catch {
    return null;
  }
}

/**
 * Shock answers `{"data":null,"error":["…"],"status":403}`. The summarizer in
 * `describeUpstreamResponse` would print that JSON as it is, so pass on only
 * the first message. An envelope whose `error` list holds no message (empty,
 * or only non-strings and blanks) yields "", so the user sees just the status
 * and never the raw JSON. Any other body (a maintenance page, plain text, JSON
 * that is not this envelope) is left to it unchanged.
 */
function shockErrorText(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    if (!Array.isArray(parsed.error)) return body;
    return (
      parsed.error.find(
        (entry): entry is string =>
          typeof entry === "string" && entry.trim() !== "",
      ) ?? ""
    );
  } catch {
    return body;
  }
}

/**
 * `streamBody` lets go of `fetchUpstream`'s budget at the headers, so a failed
 * answer's body is read under its own: aborting the request's signal both ends
 * the wait and closes the connection. A body that does not arrive in time reads
 * as empty, so the status still reaches the user.
 */
async function readShockErrorBody(
  response: Response,
  abort: AbortController,
): Promise<string> {
  const budget = AbortSignal.timeout(upstreamTimeoutMs.fileStorage);
  const stop = () => {
    abort.abort(budget.reason);
  };
  budget.addEventListener("abort", stop, { once: true });
  try {
    return await response.text();
  } catch {
    return "";
  } finally {
    budget.removeEventListener("abort", stop);
  }
}

const emptyContentRangePattern = /^bytes\s+\*\/0$/i;

export async function resolveWorkspaceDownload(
  segments: string[],
  options?: ResolveWorkspaceDownloadOptions,
): Promise<ResolvedDownload | NextResponse> {
  const session = await readAuthSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required", code: "session_expired" },
      { status: 401 },
    );
  }

  const workspacePath = buildWorkspacePath(segments);

  const wsResponse = await fetchUpstream(
    getRequiredEnv("WORKSPACE_API_URL"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/jsonrpc+json",
        Authorization: session.token,
      },
      body: JSON.stringify({
        id: 1,
        method: "Workspace.get_download_url",
        params: [{ objects: [workspacePath] }],
        jsonrpc: "2.0",
      }),
    },
    {
      service: upstreamServices.workspace,
      timeoutMs: upstreamTimeoutMs.workspace,
    },
  );

  // The budget also bounds the Workspace's body, so a mid-body failure is
  // reported as the Workspace's, not file storage's.
  const bodyFailure = (error: unknown): never => {
    const failure = describeUpstreamFailure(error, upstreamServices.workspace, {
      timeoutMs: upstreamTimeoutMs.workspace,
      host: hostOf(wsResponse.url),
    });
    throw failure ? new UpstreamError(failure, { cause: error }) : error;
  };

  if (!wsResponse.ok) {
    const responseText = await wsResponse.text().catch(bodyFailure);
    console.error(
      `BV-BRC API error from ${hostOf(wsResponse.url) ?? "the workspace"}:`,
      wsResponse.status,
      wsResponse.statusText,
      responseText,
    );
    // The Workspace reports its own errors as a JSON-RPC error inside an HTTP
    // 500: pass the message on, as a 404 when the object is missing.
    const rpcMessage = jsonRpcErrorMessage(responseText);
    if (rpcMessage) {
      const status = isWorkspaceObjectMissing(new Error(rpcMessage))
        ? 404
        : wsResponse.status;
      return NextResponse.json(
        { error: rpcMessage, code: statusToErrorCode(status) },
        { status },
      );
    }
    const failure = describeUpstreamResponse(
      wsResponse,
      responseText,
      upstreamServices.workspace,
    );
    return NextResponse.json(
      { error: failure.message, code: statusToErrorCode(failure.status) },
      { status: failure.status },
    );
  }

  const data = (await wsResponse.json().catch(bodyFailure)) as {
    result?: [[string]];
  } | null;
  const downloadUrl = data?.result?.[0]?.[0];

  if (!downloadUrl) {
    return NextResponse.json(
      { error: "Download URL not found for the requested path" },
      { status: 404 },
    );
  }

  const rangeMaxBytes =
    options?.rangeMaxBytes !== undefined &&
    Number.isFinite(options.rangeMaxBytes) &&
    options.rangeMaxBytes > 0
      ? Math.floor(options.rangeMaxBytes)
      : undefined;

  // Only the wait for Shock to start answering is bounded; the file streams unbounded.
  // `shockAbort` cuts off a failed answer's body (`readShockErrorBody`); it is never aborted on success.
  let shockAbort = new AbortController();
  let shockResponse = await fetchUpstream(
    downloadUrl,
    {
      signal: shockAbort.signal,
      ...(rangeMaxBytes !== undefined
        ? { headers: { Range: `bytes=0-${String(rangeMaxBytes)}` } }
        : {}),
    },
    {
      service: upstreamServices.fileStorage,
      timeoutMs: upstreamTimeoutMs.fileStorage,
      streamBody: true,
    },
  );

  // RFC 9110: a Range request on a 0-byte resource returns 416 with `Content-Range: bytes */0`.
  // Some proxies also answer 416 when they cannot honor a Range header; retry once without Range.
  if (rangeMaxBytes !== undefined && shockResponse.status === 416) {
    const contentRange = shockResponse.headers.get("Content-Range");
    shockResponse.body?.cancel().catch(() => undefined);
    if (contentRange && emptyContentRangePattern.test(contentRange.trim())) {
      const filename = segments[segments.length - 1] ?? "download";
      const contentType = getMimeType(filename);
      return {
        shockResponse: new Response("", {
          status: 200,
          headers: { "Content-Length": "0" },
        }),
        filename,
        contentType,
      };
    }
    shockAbort = new AbortController();
    shockResponse = await fetchUpstream(
      downloadUrl,
      { signal: shockAbort.signal },
      {
        service: upstreamServices.fileStorage,
        timeoutMs: upstreamTimeoutMs.fileStorage,
        streamBody: true,
      },
    );
  }

  if (!shockResponse.ok) {
    const responseText = await readShockErrorBody(shockResponse, shockAbort);
    console.error(
      `Shock download error from ${hostOf(shockResponse.url) ?? "the file store"}:`,
      shockResponse.status,
      shockResponse.statusText,
      responseText,
    );
    const failure = describeUpstreamResponse(
      shockResponse,
      shockErrorText(responseText),
      upstreamServices.fileStorage,
    );
    return NextResponse.json(
      { error: failure.message, code: statusToErrorCode(failure.status) },
      { status: failure.status },
    );
  }

  const filename = segments[segments.length - 1] ?? "download";
  const contentType = getMimeType(filename);

  return { shockResponse, filename, contentType };
}
