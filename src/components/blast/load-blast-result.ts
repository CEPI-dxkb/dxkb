import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import { shouldRetryQuery } from "@/lib/api/query-retry";
import { ApiCallError, statusToErrorCode } from "@/lib/api/types";
import {
  BlastOutputFormatError,
  parseBlastOutput,
} from "@/lib/blast/parse-blast-output";
import type { BlastHitMetadata, BlastResultSet } from "@/lib/blast/types";
import { formatFileSize } from "@/lib/services/workspace/helpers";

/** A `blast_out.json` over this is not parsed in the browser: it would freeze the tab, so the page offers the raw file instead. */
export const maxBlastResultBytes = 30 * 1024 * 1024;

/**
 * `blast_out.json` is over the size limit; `rawUrl` serves the file as it is.
 * `atLeast` marks a size counted while streaming, where the reader stopped at the
 * limit and the file's real size is unknown (a production response is
 * compressed, so it arrives with no `content-length`).
 */
export class BlastResultTooLargeError extends Error {
  readonly sizeBytes: number;
  readonly rawUrl: string;
  readonly atLeast: boolean;

  constructor(
    sizeBytes: number,
    rawUrl: string,
    { limitBytes = maxBlastResultBytes, atLeast = false } = {},
  ) {
    // A streamed count is only where the reader stopped, so the message names the limit alone.
    super(
      atLeast
        ? `blast_out.json is over the ${formatFileSize(limitBytes)} this page can show.`
        : `blast_out.json is ${formatFileSize(sizeBytes)}, over the ${formatFileSize(limitBytes)} this page can show.`,
    );
    this.name = "BlastResultTooLargeError";
    this.sizeBytes = sizeBytes;
    this.rawUrl = rawUrl;
    this.atLeast = atLeast;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The view route answers a failure with `{error, code}`; the message is kept as the route wrote it. */
async function failureOf(
  response: Response,
  fileName: string,
): Promise<ApiCallError> {
  const body: unknown = await response.json().catch(() => null);
  const payload = isRecord(body) ? body : {};
  const message =
    typeof payload.error === "string" && payload.error.trim() !== ""
      ? payload.error
      : typeof payload.message === "string" && payload.message.trim() !== ""
        ? payload.message
        : `Could not read ${fileName}: HTTP ${String(response.status)} ${response.statusText}`.trim();
  return new ApiCallError({
    message,
    status: response.status,
    code: statusToErrorCode(response.status),
  });
}

function declaredSize(response: Response): number | null {
  const header = response.headers.get("content-length");
  if (header === null) return null;
  const size = Number(header);
  return Number.isFinite(size) ? size : null;
}

/**
 * The body as text, refusing one over `maxBytes` before it is held whole. A
 * declared `content-length` is checked first, but production does not send one
 * (Next compresses a JSON response and drops the header), so the bytes are also
 * counted as they stream in and the read is cancelled at the limit. Bytes are
 * counted after decompression, which is what parsing has to hold.
 */
async function readTextWithinLimit(
  response: Response,
  maxBytes: number,
  rawUrl: string,
): Promise<string> {
  const declared = declaredSize(response);
  if (declared !== null && declared > maxBytes) {
    void response.body?.cancel();
    throw new BlastResultTooLargeError(declared, rawUrl, {
      limitBytes: maxBytes,
    });
  }

  const reader = response.body?.getReader();
  if (!reader) return response.text();

  const decoder = new TextDecoder();
  let seenBytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    seenBytes += value.byteLength;
    if (seenBytes > maxBytes) {
      void reader.cancel();
      throw new BlastResultTooLargeError(seenBytes, rawUrl, {
        limitBytes: maxBytes,
        atLeast: true,
      });
    }
    // `stream` keeps a character that a chunk boundary splits in two.
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function parseJsonText(text: string, fileName: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new BlastOutputFormatError(
      `${fileName} is not valid JSON: ${error instanceof Error ? error.message : "it could not be parsed"}`,
    );
  }
}

/**
 * The result query's `retry`: a file over the size limit, or one that is not JSON or not a BLAST result, fails the
 * same way on every read (and an oversized one would be downloaded again), so neither is retried; anything else
 * (network, HTTP) keeps the app's default, `shouldRetryQuery`.
 */
export function shouldRetryBlastResult(
  failureCount: number,
  error: unknown,
): boolean {
  if (
    error instanceof BlastResultTooLargeError ||
    error instanceof BlastOutputFormatError
  ) {
    return false;
  }
  return shouldRetryQuery(failureCount, error);
}

/**
 * `blast_out.metadata.json` is an optional extra (a real run for a BV-BRC
 * database writes `{}`), so a missing, oversized, unreadable or malformed file
 * means "no metadata", never an error.
 */
async function loadMetadata(
  url: string,
  signal: AbortSignal | undefined,
  maxBytes: number,
): Promise<Record<string, BlastHitMetadata> | null> {
  try {
    const response = await fetch(url, { credentials: "include", signal });
    if (!response.ok) return null;
    const parsed: unknown = JSON.parse(
      await readTextWithinLimit(response, maxBytes, url),
    );
    return isRecord(parsed) ? (parsed as Record<string, BlastHitMetadata>) : null;
  } catch {
    return null;
  }
}

/**
 * Reads and parses a BLAST job's result files from the workspace view route
 * (`Cache-Control: no-store`, so a re-run never reads a stale file). A module
 * function, not part of the component: it guards size before parsing and turns
 * a malformed file into a readable error, which the React Compiler would skip a
 * component for.
 *
 * Raw same-origin `fetch`, not `apiGet`, on purpose: `apiGet` reads the whole
 * body before returning, and the size guard needs the headers and the raw
 * stream. Do not swap it.
 */
export async function loadBlastResult(
  paths: { json: string; metadata: string },
  signal?: AbortSignal,
  maxBytes = maxBlastResultBytes,
): Promise<BlastResultSet> {
  const jsonUrl = getProxyUrl(paths.json);
  // Started now so the two files load together; it never rejects.
  const metadataRequest = loadMetadata(
    getProxyUrl(paths.metadata),
    signal,
    maxBytes,
  );

  const response = await fetch(jsonUrl, { credentials: "include", signal });
  if (!response.ok) throw await failureOf(response, "blast_out.json");

  const raw = parseJsonText(
    await readTextWithinLimit(response, maxBytes, jsonUrl),
    "blast_out.json",
  );
  return parseBlastOutput(raw, await metadataRequest);
}
