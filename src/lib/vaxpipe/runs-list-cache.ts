import { createHash } from "node:crypto";

import { registerAccountCacheClear } from "@/lib/account-caches";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";

/**
 * Short per-user in-memory TTL cache for GoWe's multi-page submissions listing,
 * avoiding redundant 1-5 page GoWe fan-out when multiple surfaces poll or mount
 * within seconds. Keyed by a SHA-256 hash of userId + token + GoWe origin so
 * entries can never cross users or tokens and raw tokens are never stored as keys.
 */
const runsListCacheTtlMs = 10_000;
const runsListCacheMaxEntries = 200;
const runsListGenerationMaxEntries = 500;

export interface RunsListPayload {
  runs: VaxpipeRunListItem[];
  hasMore: boolean;
}

interface CachedRunsList extends RunsListPayload {
  expiresAt: number;
}

const runsListCache = new Map<string, CachedRunsList>();
const runsListGenerations = new Map<string, number>();
let generationCounter = 0;
let clearBaseline = 0;

registerAccountCacheClear(() => {
  runsListCache.clear();
  runsListGenerations.clear();
  generationCounter += 1;
  clearBaseline = generationCounter;
});

function runsListCacheKey(userId: string, token: string): string {
  const origin = process.env.GOWE_API_URL ?? "";
  return createHash("sha256")
    .update(`${userId}\0${token}\0${origin}`)
    .digest("hex");
}

/**
 * Captures the user's current invalidation generation before an upstream fetch.
 * Passing this value to `setCachedRunsList` prevents an older in-flight GET from
 * repopulating the cache after a concurrent mutation (submit or cancel).
 */
export function captureRunsListGeneration(userId: string, token: string): number {
  const key = runsListCacheKey(userId, token);
  return runsListGenerations.get(key) ?? clearBaseline;
}

export function getCachedRunsList(
  userId: string,
  token: string,
  now = Date.now(),
): RunsListPayload | null {
  const key = runsListCacheKey(userId, token);
  const entry = runsListCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    runsListCache.delete(key);
    return null;
  }
  return { runs: entry.runs, hasMore: entry.hasMore };
}

export function setCachedRunsList(
  userId: string,
  token: string,
  value: RunsListPayload,
  generation: number,
  now = Date.now(),
): void {
  const key = runsListCacheKey(userId, token);
  const currentGeneration = runsListGenerations.get(key) ?? clearBaseline;
  if (currentGeneration !== generation) return;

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

export function invalidateRunsListCache(userId: string, token: string): void {
  const key = runsListCacheKey(userId, token);
  runsListCache.delete(key);
  generationCounter += 1;
  if (
    runsListGenerations.size >= runsListGenerationMaxEntries &&
    !runsListGenerations.has(key)
  ) {
    const oldestKey = runsListGenerations.keys().next().value;
    if (oldestKey !== undefined) runsListGenerations.delete(oldestKey);
  }
  runsListGenerations.set(key, generationCounter);
}
