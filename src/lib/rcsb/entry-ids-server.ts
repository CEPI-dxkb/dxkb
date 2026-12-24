import "server-only";

import {
  describeUpstreamFailure,
  fetchUpstream,
  hostOf,
  UpstreamError,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { isUpstreamOutageError } from "@/lib/api/upstream-outage";
import { getOptionalEnv } from "@/lib/env";
import { isPdbId } from "@/lib/protein-structure-view/mode";
import {
  entryIdPage,
  isEntryIdPrefix,
  normalizeEntryIdPrefix,
  parseRcsbEntryIds,
  type EntryIdPageResponse,
  type EntryIdVerdict,
} from "@/lib/rcsb/entry-ids";
import { createSharedCache } from "@/lib/shared-cache";

export const rcsbEntryIdsUrl =
  "https://data.rcsb.org/rest/v1/holdings/current/entry_ids";

const rcsbService = upstreamServices.rcsb;
const entryIdPagePattern = /^\d{1,5}$/;

export type EntryIdRequest =
  | { kind: "page"; prefix: string; page: number; retry: boolean }
  | { kind: "verdict"; id: string; retry: boolean }
  | { kind: "invalid"; error: string };

/** Reads `prefix` (with an optional `page`) or `id`, plus `retry=1`, which forgets a cached failure. */
export function parseEntryIdRequest(params: URLSearchParams): EntryIdRequest {
  const prefix = params.get("prefix");
  const id = params.get("id");
  const retry = params.get("retry") === "1";
  if (id !== null && prefix === null) {
    const entryId = id.trim().toUpperCase();
    return isPdbId(entryId)
      ? { kind: "verdict", id: entryId, retry }
      : {
          kind: "invalid",
          error: "id must be a PDB ID: a digit followed by 3 letters or digits.",
        };
  }
  if (prefix === null || id !== null) {
    return { kind: "invalid", error: "Send exactly one of prefix and id." };
  }
  const normalized = normalizeEntryIdPrefix(prefix);
  if (!isEntryIdPrefix(normalized)) {
    return { kind: "invalid", error: "prefix must be at most 4 letters or digits." };
  }
  const page = params.get("page") ?? "0";
  if (!entryIdPagePattern.test(page)) {
    return { kind: "invalid", error: "page must be a whole number from 0 to 99999." };
  }
  return { kind: "page", prefix: normalized, page: Number(page), retry };
}

function entryIdsSourceUrl(): string {
  return getOptionalEnv("RCSB_ENTRY_IDS_URL") ?? rcsbEntryIdsUrl;
}

function malformedList(cause: unknown): UpstreamError {
  return new UpstreamError(
    {
      status: 502,
      code: "upstream_error",
      message: "RCSB returned its entry list in an unexpected format.",
    },
    { cause },
  );
}

async function listResponseError(response: Response): Promise<UpstreamError> {
  const error = await upstreamResponseError(response, rcsbService);
  if (error.status >= 500) return error;
  // A refusal of our fixed URL is RCSB's failure, not the browser's bad request.
  return new UpstreamError({
    status: 502,
    code: "upstream_error",
    message: error.message,
    host: error.host,
  });
}

async function readEntryIds(response: Response, url: string): Promise<string[]> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    // The budget also bounds the body, whose timeout arrives as a raw `TimeoutError`.
    const failure = describeUpstreamFailure(error, rcsbService, {
      timeoutMs: upstreamTimeoutMs.rcsb,
      host: hostOf(url),
    });
    throw failure ? new UpstreamError(failure, { cause: error }) : malformedList(error);
  }
  try {
    return parseRcsbEntryIds(body).sort();
  } catch (error) {
    throw malformedList(error);
  }
}

/** Logs an outage here, once per load; the route logs anything else. */
async function loadEntryIds(url: string): Promise<readonly string[]> {
  try {
    const response = await fetchUpstream(
      url,
      { headers: { Accept: "application/json" } },
      { service: rcsbService, timeoutMs: upstreamTimeoutMs.rcsb },
    );
    if (!response.ok) throw await listResponseError(response);
    return await readEntryIds(response, url);
  } catch (error) {
    if (isUpstreamOutageError(error, rcsbService)) {
      console.error("RCSB entry list failed:", error);
    }
    throw error;
  }
}

// One key, so no breaker: a cached outage already fails every request at once for `retryMs`.
const entryIdsCache = createSharedCache<string, readonly string[]>({
  name: "rcsb-entry-ids",
  load: (url) => loadEntryIds(url),
  freshMs: 6 * 60 * 60 * 1000,
  retryMs: 60_000,
  cacheError: (error) => isUpstreamOutageError(error, rcsbService),
});

function sharedEntryIds(retry: boolean): Promise<readonly string[]> {
  const url = entryIdsSourceUrl();
  if (retry) entryIdsCache.forgetFailure(url);
  return entryIdsCache.get(url);
}

/** The first index from `start` whose ID fails `holds`, which must hold for a run of sorted IDs and then never again. */
function partitionPoint(
  ids: readonly string[],
  start: number,
  holds: (id: string) => boolean,
): number {
  let low = start;
  let high = ids.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (holds(ids[middle])) low = middle + 1;
    else high = middle;
  }
  return low;
}

export async function getRcsbEntryIdPage(
  prefix: string,
  page: number,
  { retry = false }: { retry?: boolean } = {},
): Promise<EntryIdPageResponse> {
  const ids = await sharedEntryIds(retry);
  const from = partitionPoint(ids, 0, (id) => id < prefix);
  const to = partitionPoint(ids, from, (id) => id.startsWith(prefix));
  const matches = from === 0 && to === ids.length ? ids : ids.slice(from, to);
  return { prefix, ...entryIdPage(matches, page) };
}

export async function getRcsbEntryIdVerdict(
  id: string,
  { retry = false }: { retry?: boolean } = {},
): Promise<EntryIdVerdict> {
  const ids = await sharedEntryIds(retry);
  const at = partitionPoint(ids, 0, (entryId) => entryId < id);
  return { id, exists: ids[at] === id };
}
