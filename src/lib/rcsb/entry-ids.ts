/**
 * RCSB's list of current Protein Data Bank entry IDs, which the structure
 * pickers offer as a dropdown. The browser reads it directly, as the structure
 * viewer reads `files.rcsb.org`; it is public and carries no credentials.
 */

export const rcsbEntryIdsUrl =
  "https://data.rcsb.org/rest/v1/holdings/current/entry_ids";

/** How many IDs the dropdown shows at a time; the full list is ~230,000. */
export const entryIdPageSize = 20;

export function parseRcsbEntryIds(body: unknown): string[] {
  if (!Array.isArray(body) || !body.every((id) => typeof id === "string")) {
    throw new Error("RCSB returned its entry list in an unexpected format.");
  }
  return body.map((id: string) => id.toUpperCase());
}

/** What is typed, as the list is searched: trimmed and in upper case. */
export function normalizeEntryIdPrefix(text: string): string {
  return text.trim().toUpperCase();
}

export async function fetchRcsbEntryIds(
  signal?: AbortSignal,
): Promise<string[]> {
  const response = await fetch(rcsbEntryIdsUrl, { signal });
  if (!response.ok) {
    throw new Error(
      `RCSB did not return its entry list (HTTP ${String(response.status)}).`,
    );
  }
  return parseRcsbEntryIds(await response.json());
}

/** The IDs that start with `query`, ignoring case and surrounding spaces. */
export function filterEntryIds(ids: readonly string[], query: string) {
  const prefix = query.trim().toUpperCase();
  return prefix ? ids.filter((id) => id.startsWith(prefix)) : ids;
}

const entryIdSets = new WeakMap<readonly string[], ReadonlySet<string>>();

/** A lookup for `ids`, built once per list. */
export function entryIdSet(ids: readonly string[]): ReadonlySet<string> {
  let set = entryIdSets.get(ids);
  if (!set) {
    set = new Set(ids);
    entryIdSets.set(ids, set);
  }
  return set;
}

export interface EntryIdPage {
  items: readonly string[];
  /** Zero-based position of the first item in the matches. */
  start: number;
  total: number;
  pageCount: number;
  /** The page shown, after clamping the one asked for into range. */
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/** `/api/rcsb/entry-ids?prefix=&page=`: one page of the IDs starting with `prefix`. */
export interface EntryIdPageResponse extends EntryIdPage {
  prefix: string;
}

/** `/api/rcsb/entry-ids?id=`; while the server holds no list the route answers an error, never `exists: false`. */
export interface EntryIdVerdict {
  id: string;
  exists: boolean;
}

export function entryIdPage(
  matches: readonly string[],
  requestedPage: number,
  pageSize = entryIdPageSize,
): EntryIdPage {
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(Math.max(0, requestedPage), pageCount - 1);
  const start = page * pageSize;
  return {
    items: matches.slice(start, start + pageSize),
    start,
    total: matches.length,
    pageCount,
    page,
    hasPrevious: page > 0,
    hasNext: page < pageCount - 1,
  };
}
