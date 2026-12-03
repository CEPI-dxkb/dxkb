import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import { throwResponseError } from "@/lib/api/client";
import { shouldRetryQuery } from "@/lib/api/query-retry";
import {
  BlastOutputFormatError,
  parseBlastOutput,
} from "@/lib/blast/parse-blast-output";
import type { BlastHitMetadata, BlastResultSet } from "@/lib/blast/types";
import { formatFileSize } from "@/lib/services/workspace/helpers";

/** A `blast_out.json` over this is not parsed in the browser: it would freeze the tab, so the page offers the raw file instead. */
export const maxBlastResultBytes = 30 * 1024 * 1024;

/**
 * How long the hits wait for `blast_out.metadata.json` once `blast_out.json` is read. The metadata is optional, and the
 * workspace route bounds only the wait for a response's headers, so a body that stalls would otherwise hold the hits
 * back for good; past this the hits are shown without it.
 */
export const metadataWaitMs = 10_000;

/**
 * How long the `blast_out.json` body may go without a chunk before the read gives up. The workspace route bounds only
 * the wait for a response's headers, so a connection that stalls after them would leave the hits on their skeleton for
 * good. Each chunk that arrives starts the wait again, so a large file on a slow link still loads: it is a limit on
 * silence, not on the whole read.
 */
export const resultReadIdleMs = 30_000;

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

function declaredSize(response: Response): number | null {
  const header = response.headers.get("content-length");
  if (header === null) return null;
  const size = Number(header);
  return Number.isFinite(size) ? size : null;
}

/**
 * The next chunk of `reader`. With `idle` set, a chunk that has not arrived within `idle.ms` cancels the reader (which
 * closes the connection) and fails the read, so a stalled body ends in an error the page can show. The timer lives
 * only while a read is pending: it is cleared by the chunk, the stream's failure (an abort) or its own firing.
 */
async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  idle: { ms: number; fileName: string } | undefined,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (!idle) return reader.read();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      // Rejected first: cancelling resolves the pending read at once, which would win the race below.
      reject(
        new Error(
          `Reading ${idle.fileName} stalled: no data for ${String(idle.ms / 1_000)} s.`,
        ),
      );
      void reader.cancel();
    }, idle.ms);
  });
  try {
    return await Promise.race([reader.read(), stalled]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The body as text, refusing one over `maxBytes` before it is held whole. A
 * declared `content-length` is checked first, but production does not send one
 * (Next compresses a JSON response and drops the header), so the bytes are also
 * counted as they stream in and the read is cancelled at the limit. Bytes are
 * counted after decompression, which is what parsing has to hold. `idle`, when
 * given, ends a body that stops sending (see `readChunk`).
 */
async function readTextWithinLimit(
  response: Response,
  maxBytes: number,
  rawUrl: string,
  idle?: { ms: number; fileName: string },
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
    const { done, value } = await readChunk(reader, idle);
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

/** `request`'s answer, or `fallback` when it has not answered within `ms`. */
function answerWithin<T>(
  request: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(fallback);
    }, ms);
    void request.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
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
 * stream. Do not swap it. A failure still goes through `apiGet`'s
 * `throwResponseError`, so an expired session reloads to sign in.
 *
 * The result file's body must keep arriving: `resultReadIdleMs` without a chunk
 * ends the read with an error, which the page shows with a Retry. The optional
 * metadata loads beside the result file, and the hits wait for it
 * at most `metadataWaitMs` after the result file is read; past that the hits
 * come without it. However the function exits (the hits, a failed or oversized
 * or malformed result file, an abort), the metadata read is stopped and the
 * listener on the caller's signal is removed, so a stalled metadata body is never
 * left open (each Retry would add another).
 */
export async function loadBlastResult(
  paths: { json: string; metadata: string },
  signal?: AbortSignal,
  maxBytes = maxBlastResultBytes,
): Promise<BlastResultSet> {
  const jsonUrl = getProxyUrl(paths.json);
  // Its own controller, so the exit below can stop it; the caller's signal stops it too.
  const metadataController = new AbortController();
  const stopMetadata = () => {
    metadataController.abort();
  };
  signal?.addEventListener("abort", stopMetadata, { once: true });
  try {
    // Started now so the two files load together; it never rejects.
    const metadataRequest = loadMetadata(
      getProxyUrl(paths.metadata),
      metadataController.signal,
      maxBytes,
    );

    const response = await fetch(jsonUrl, { credentials: "include", signal });
    if (!response.ok) await throwResponseError(response);

    const raw = parseJsonText(
      await readTextWithinLimit(response, maxBytes, jsonUrl, {
        ms: resultReadIdleMs,
        fileName: "blast_out.json",
      }),
      "blast_out.json",
    );
    const metadata = await answerWithin(metadataRequest, metadataWaitMs, null);
    return parseBlastOutput(raw, metadata);
  } finally {
    signal?.removeEventListener("abort", stopMetadata);
    // A read that finished is unaffected; one still running (the wait ran out, or the result file failed) is stopped.
    stopMetadata();
  }
}
