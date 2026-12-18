import { isGatewayTimeoutStatus } from "@/lib/api/upstream-failure";
import { encodePathSegment } from "@/lib/url";
import { downloadFormats, type DownloadRequest } from "./downloads";
import {
  fastaContentType,
  maxFastaIds,
  type FastaRequest,
  type FastaResource,
} from "./fasta";
import {
  joinTooBroadCode,
  readJoinTooBroadDetails,
  type JoinTooBroadDetails,
} from "./join-too-broad";
import { maxExportRows, maxRequestBytes, sortKeys } from "./types";
import type {
  CollectionRequest,
  CollectionResult,
  DataResource,
  ExportRequest,
  ExportResult,
  MemberRequest,
  MemberResult,
  RowsResult,
  SelectedRequest,
} from "./types";

interface DataRepositoryErrorExtras {
  details?: JoinTooBroadDetails;
  /** The status the BV-BRC data service answered, when it differs from `status`, the route's own. */
  upstreamStatus?: number;
  /** An id from the data service's edge that support can look up. */
  reference?: string;
}

export class DataRepositoryError extends Error {
  readonly details: JoinTooBroadDetails | undefined;
  readonly upstreamStatus: number | undefined;
  readonly reference: string | undefined;

  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number,
    extras?: DataRepositoryErrorExtras,
  ) {
    super(message);
    this.name = "DataRepositoryError";
    this.details = extras?.details;
    this.upstreamStatus = extras?.upstreamStatus;
    this.reference = extras?.reference;
  }
}

const maxRateLimitRetries = 3;
const defaultRetryDelayMs = 1_000;

const encoder = new TextEncoder();

function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

/**
 * Long ids reach the byte cap before the id cap, so counting ids alone would
 * draw a 413.
 * Repeats are dropped first because an id repeated across batches would be in
 * the file twice.
 */
function fastaBodies(request: FastaRequest): string[] {
  const emptyBytes = jsonBytes({ type: request.type, ids: [] });
  const batches: string[][] = [];
  let batch: string[] = [];
  let bytes = emptyBytes;
  for (const id of new Set(request.ids)) {
    const idBytes = jsonBytes(id);
    if (
      batch.length === maxFastaIds ||
      (batch.length > 0 && bytes + 1 + idBytes > maxRequestBytes)
    ) {
      batches.push(batch);
      batch = [];
      bytes = emptyBytes;
    }
    bytes += idBytes + (batch.length > 0 ? 1 : 0);
    batch.push(id);
  }
  if (batch.length > 0) batches.push(batch);
  return batches.map((ids) => JSON.stringify({ type: request.type, ids }));
}

function retryDelay(response: Response): number | undefined {
  const header = response.headers.get("Retry-After");
  if (header === null) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1_000 : undefined;
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException("The operation was aborted.", "AbortError");
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));

  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }

    const onAbort = () => {
      clearTimeout(timeout);
      reject(abortError(signal));
    };
    const timeout = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * `startNativeDownload` shares this, so both download paths wait out a
 * throttled request alike.
 */
export async function retryRateLimited<T>(
  attempt: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  let retries = 0;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof DataRepositoryError) || error.status !== 429) {
        throw error;
      }
      if (retries >= maxRateLimitRetries) {
        throw error;
      }
      const delay =
        error.retryAfterMs ?? defaultRetryDelayMs * Math.pow(2, retries);
      retries += 1;
      await wait(delay, signal);
    }
  }
}

/** The message for a response whose body carries no `error` string: a proxy or gateway in front of our route answered. */
function statusFallback(response: Response): string {
  const { status } = response;
  const lead = isGatewayTimeoutStatus(status)
    ? "The BV-BRC data service did not respond"
    : status === 502 || status === 503
      ? "The BV-BRC data service is unavailable"
      : undefined;
  if (!lead) return `Data request failed with status ${String(status)}.`;
  const statusText = response.statusText.trim();
  return `${lead} (HTTP ${String(status)}${statusText ? ` ${statusText}` : ""}).`;
}

function readHttpStatus(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 599
    ? value
    : undefined;
}

function readReference(value: unknown): string | undefined {
  return typeof value === "string" && /^[\w.-]{1,64}$/.test(value)
    ? value
    : undefined;
}

async function responseError(response: Response): Promise<DataRepositoryError> {
  const payload: unknown = await response.json().catch(() => null);
  const body =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  return new DataRepositoryError(
    typeof body.error === "string" ? body.error : statusFallback(response),
    response.status,
    typeof body.code === "string" ? body.code : "request_failed",
    retryDelay(response),
    {
      details:
        body.code === joinTooBroadCode
          ? readJoinTooBroadDetails(body)
          : undefined,
      upstreamStatus: readHttpStatus(body.upstreamStatus),
      reference: readReference(body.reference),
    },
  );
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw await responseError(response);
  return (await response.json().catch(() => null)) as T;
}

function collectionParams(request: CollectionRequest): URLSearchParams {
  const params = new URLSearchParams({ operation: request.operation });
  if (request.rql) params.set("rql", request.rql);
  if (request.keyword) params.set("keyword", request.keyword);
  if (request.keywordMode) params.set("keywordMode", request.keywordMode);
  if (request.page) params.set("page", String(request.page));
  if (request.pageSize) params.set("pageSize", String(request.pageSize));
  if (request.sort)
    params.set(
      "sort",
      sortKeys(request.sort)
        .map((key) => `${key.field}:${key.direction}`)
        .join(","),
    );
  for (const field of request.fields ?? []) params.append("field", field);
  for (const facet of request.facets ?? []) params.append("facet", facet);
  if (request.facetLimit !== undefined)
    params.set("facetLimit", String(request.facetLimit));
  return params;
}

export class DataRepository {
  constructor(private readonly basePath = "/api/data") {}

  collection<T extends Record<string, unknown> = Record<string, unknown>>(
    resource: DataResource,
    request: Omit<CollectionRequest, "operation">,
    signal?: AbortSignal,
  ): Promise<CollectionResult<T>> {
    const params = collectionParams({ operation: "collection", ...request });
    return fetch(`${this.basePath}/${resource}?${params}`, {
      credentials: "include",
      signal,
    }).then(parseResponse<CollectionResult<T>>);
  }

  member<T extends Record<string, unknown> = Record<string, unknown>>(
    resource: DataResource,
    request: Omit<MemberRequest, "operation">,
    signal?: AbortSignal,
  ): Promise<MemberResult<T>> {
    const params = new URLSearchParams({ operation: "member", id: request.id });
    if (request.idField) params.set("idField", request.idField);
    for (const field of request.fields ?? []) params.append("field", field);
    return fetch(`${this.basePath}/${resource}?${params}`, {
      credentials: "include",
      signal,
    }).then(parseResponse<MemberResult<T>>);
  }

  selected<T extends Record<string, unknown> = Record<string, unknown>>(
    resource: DataResource,
    request: Omit<SelectedRequest, "operation">,
    signal?: AbortSignal,
  ): Promise<RowsResult<T>> {
    return this.post(resource, { operation: "selected", ...request }, signal);
  }

  /** `total` is the query's full match count when the gateway knows it (see `ExportResult`). */
  export<T extends Record<string, unknown> = Record<string, unknown>>(
    resource: DataResource,
    request: Omit<ExportRequest, "operation">,
    signal?: AbortSignal,
  ): Promise<ExportResult<T>> {
    return this.post(resource, { operation: "export", ...request }, signal);
  }

  async exportAll<
    T extends Record<string, unknown> = Record<string, unknown>,
  >(
    resource: DataResource,
    request: Omit<ExportRequest, "operation" | "limit" | "offset">,
    signal?: AbortSignal,
  ): Promise<ExportResult<T>> {
    return retryRateLimited(
      () =>
        this.export<T>(
          resource,
          {
            ...request,
            limit: maxExportRows,
            offset: 0,
          },
          signal,
        ),
      signal,
    );
  }

  /**
   * Batches go out sequentially so a large selection cannot burst through the
   * route's rate limit, and a rate-limited batch is retried so batches already
   * fetched are not lost.
   * An empty `Blob` means nothing matched; the caller decides how to say so.
   */
  async fasta(
    resource: FastaResource,
    request: FastaRequest,
    signal?: AbortSignal,
  ): Promise<Blob> {
    const parts: string[] = [];
    for (const body of fastaBodies(request)) {
      const text = await retryRateLimited(async () => {
        const response = await fetch(`${this.basePath}/${resource}/fasta`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body,
          signal,
        });
        if (!response.ok) throw await responseError(response);
        return response.text();
      }, signal);
      // A part without a trailing newline would glue its last line onto the
      // next part's header.
      if (text) parts.push(text.endsWith("\n") ? text : `${text}\n`);
    }
    return new Blob(parts, { type: fastaContentType });
  }

  /**
   * Held in memory for the caller to save; larger queries and whole-contig
   * files stream through `startNativeDownload`.
   * An empty `Blob` means nothing matched.
   */
  download(
    resource: DataResource,
    request: DownloadRequest,
    signal?: AbortSignal,
  ): Promise<Blob> {
    return retryRateLimited(async () => {
      const response = await fetch(
        `${this.basePath}/${encodePathSegment(resource)}/download`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          signal,
        },
      );
      if (!response.ok) throw await responseError(response);
      const blob = await response.blob();
      return blob.type
        ? blob
        : new Blob([blob], { type: downloadFormats[request.format].contentType });
    }, signal);
  }

  private post<T>(
    resource: DataResource,
    body: SelectedRequest | ExportRequest,
    signal?: AbortSignal,
  ): Promise<T> {
    return fetch(`${this.basePath}/${resource}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    }).then(parseResponse<T>);
  }
}
