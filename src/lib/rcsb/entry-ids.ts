/**
 * RCSB's current Protein Data Bank entry IDs, which the structure pickers offer as a dropdown.
 * The server holds the whole list (`entry-ids-server.ts`); the browser reads a page or a verdict from `rcsbEntryIdsRoute`.
 */

export const rcsbEntryIdsRoute = "/api/rcsb/entry-ids";

/** How many IDs the dropdown shows at a time; the full list is about 265,000. */
export const entryIdPageSize = 20;

export function parseRcsbEntryIds(body: unknown): string[] {
  // An empty list is refused too: cached, it would report every ID as absent.
  if (
    !Array.isArray(body) ||
    body.length === 0 ||
    !body.every((id) => typeof id === "string")
  ) {
    throw new Error("RCSB returned its entry list in an unexpected format.");
  }
  return body.map((id: string) => id.toUpperCase());
}

/** What is typed, as the list is searched: trimmed and in upper case. */
export function normalizeEntryIdPrefix(text: string): string {
  return text.trim().toUpperCase();
}

const entryIdPrefixPattern = /^[A-Z0-9]{0,4}$/;

/** Whether a normalized prefix is one the route answers rather than refuses with a 400. */
export function isEntryIdPrefix(prefix: string): boolean {
  return entryIdPrefixPattern.test(prefix);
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
