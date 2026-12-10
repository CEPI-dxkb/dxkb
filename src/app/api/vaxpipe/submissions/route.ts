import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { registerAccountCacheClear } from "@/lib/account-caches";
import { upstreamServices, upstreamTimeoutMs } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { withAuth } from "@/lib/auth/server/route";
import { vaxpipeSubmitSchema } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import {
  asRecord,
  asString,
  type VaxpipeRunListItem,
} from "@/lib/vaxpipe/gowe-types";
import {
  goweCall,
  goweFailure,
  property,
  type GoweResult,
} from "@/lib/vaxpipe/gowe-http";
import { buildRunList } from "@/lib/vaxpipe/run-list";
import { submitVaxpipeRun } from "@/lib/vaxpipe/server";

/** Pages of 100 read per list: GoWe's search also matches other users' runs (an admin sees everyone's), so the count a page can hold is not the user's. */
const maxListPages = 5;
const listPageSize = 100;

/**
 * Short per-user in-memory TTL cache for GoWe's multi-page submissions listing,
 * avoiding redundant 1-5 page GoWe fan-out when multiple surfaces poll or mount
 * within seconds. Keyed by a SHA-256 hash of userId + token + GoWe origin so
 * entries can never cross users or tokens and raw tokens are never stored as keys.
 */
const runsListCacheTtlMs = 10_000;
const runsListCacheMaxEntries = 200;

interface CachedRunsList {
  runs: VaxpipeRunListItem[];
  hasMore: boolean;
  expiresAt: number;
}

const runsListCache = new Map<string, CachedRunsList>();

registerAccountCacheClear(() => {
  runsListCache.clear();
});

function runsListCacheKey(userId: string, token: string): string {
  const origin = process.env.GOWE_API_URL ?? "";
  return createHash("sha256")
    .update(`${userId}\0${token}\0${origin}`)
    .digest("hex");
}

function readCachedRunsList(
  key: string,
  now: number,
): { runs: VaxpipeRunListItem[]; hasMore: boolean } | null {
  const entry = runsListCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    runsListCache.delete(key);
    return null;
  }
  return { runs: entry.runs, hasMore: entry.hasMore };
}

function writeCachedRunsList(
  key: string,
  value: { runs: VaxpipeRunListItem[]; hasMore: boolean },
  now: number,
): void {
  if (runsListCache.size >= runsListCacheMaxEntries && !runsListCache.has(key)) {
    for (const [entryKey, entry] of runsListCache) {
      if (entry.expiresAt <= now) runsListCache.delete(entryKey);
    }
    if (runsListCache.size >= runsListCacheMaxEntries) {
      const oldestKey = runsListCache.keys().next().value;
      if (oldestKey !== undefined) runsListCache.delete(oldestKey);
    }
  }
  runsListCache.set(key, {
    runs: value.runs,
    hasMore: value.hasMore,
    expiresAt: now + runsListCacheTtlMs,
  });
}

function rowId(row: unknown): string | null {
  return asString(asRecord(row)?.id);
}

function submissionRows(data: unknown): unknown[] | null {
  const rows: unknown = Array.isArray(data)
    ? data
    : (property(data, "submissions") ?? property(data, "items"));
  return Array.isArray(rows) ? (rows as unknown[]) : null;
}

/**
 * The signed-in user's Vaxpipe runs, newest first. GoWe has no owner filter on
 * `GET /submissions`, so a page is read, merged with the next while GoWe says
 * there are more (up to `maxListPages`), and reduced by `buildRunList`;
 * `hasMore` tells the page the list is cut short. A failure on any page fails
 * the list: a shorter list would read as "you have fewer runs".
 *
 * The whole listing shares one `upstreamTimeoutMs.gowe` budget, not one per
 * page (five slow pages would otherwise take minutes). A later page the budget
 * cuts short is not a failure of GoWe's: the route answers with the pages read
 * and `hasMore: true`. The first page has nothing to fall back on, so a first
 * page that does not answer fails the list with the usual "did not respond".
 */
export const GET = withAuth(async (request: NextRequest, { token, userId }) => {
  const cacheKey = runsListCacheKey(userId, token);
  const cached = readCachedRunsList(cacheKey, Date.now());
  if (cached) {
    return NextResponse.json(cached, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const budget = AbortSignal.timeout(upstreamTimeoutMs.gowe);
  const signal = AbortSignal.any([request.signal, budget]);
  try {
    const rows: unknown[] = [];
    const seenIds = new Set<string>();
    let hasMore = false;
    for (let page = 0; page < maxListPages; page += 1) {
      let answer: GoweResult;
      try {
        answer = await goweCall(
          token,
          `/submissions?search=vaxpipe&sort=created_at&dir=desc&limit=${String(listPageSize)}&offset=${String(page * listPageSize)}`,
          // The first page has its own full budget, which ends with this one.
          { signal: page === 0 ? request.signal : signal },
        );
      } catch (error) {
        if (page > 0 && budget.aborted && !request.signal.aborted) {
          hasMore = true;
          break;
        }
        throw error;
      }
      const answered = submissionRows(answer.data);
      if (!answered) {
        throw goweFailure("answered a submissions list that is not a list.");
      }
      // A GoWe that ignores `limit` answers every row at once, and spreading
      // that many into `push` throws a RangeError (a 500). Keep one page's
      // worth. It likely ignores `offset` too, so a next page would repeat
      // these rows: stop here and say the list is cut short.
      const pageRows = answered.slice(0, listPageSize);
      rows.push(...pageRows);
      if (answered.length > listPageSize) {
        hasMore = true;
        break;
      }
      const addsRun = pageRows.some((row) => {
        const id = rowId(row);
        return id !== null && !seenIds.has(id);
      });
      for (const row of pageRows) {
        const id = rowId(row);
        if (id !== null) seenIds.add(id);
      }
      // An explicit boolean `has_more` wins, even on an empty page. A full
      // page with no boolean `has_more` may well have a next one.
      const reported = property(answer.pagination, "has_more");
      hasMore =
        reported === true ||
        (typeof reported !== "boolean" && pageRows.length === listPageSize);
      if (!hasMore) break;
      // A GoWe that honours `limit` but not `offset` answers the same rows for
      // every page, and a page with no run not read before (an empty page too)
      // cannot be followed by a useful one: stop, and say the list may be cut
      // short.
      if (!addsRun) break;
    }
    const payload = { runs: buildRunList(rows, { userId }), hasMore };
    writeCachedRunsList(cacheKey, payload, Date.now());
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Vaxpipe runs list failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});

/**
 * Submits a Vaxpipe run to the GoWe workflow server: the BV-BRC AppService has
 * no Vaxpipe app. The body is the form's parameters, checked again here with the
 * form's own schema because the browser is not trusted to have run it.
 */
export const POST = withAuth(async (request: NextRequest, { token, userId }) => {
  const body: unknown = await request.json().catch(() => null);
  const parsed = vaxpipeSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid Vaxpipe parameters",
        code: "validation",
      },
      { status: 400 },
    );
  }

  try {
    const submission = await submitVaxpipeRun(token, parsed.data);
    runsListCache.delete(runsListCacheKey(userId, token));
    return NextResponse.json({
      success: true,
      job: [{ id: submission.id }],
      workflow_id: submission.workflowId,
    });
  } catch (error) {
    console.error("Vaxpipe submission failed:", error);
    return upstreamFailureResponse(error, upstreamServices.gowe);
  }
});
