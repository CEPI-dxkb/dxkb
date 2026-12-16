import type { OrganismGenusFacet } from "./types";

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

interface BucketGroup {
  name: string;
  largestCount: number;
  total: number;
}

/**
 * Merges buckets whose names differ only in letter case or whitespace; the Data API matches these
 * `string_ci` fields case-insensitively, so one `eq` on the winning spelling lists every variant.
 * The group keeps the largest-count spelling; different words ("Nasal", "Nasal swab") stay separate.
 */
export function foldFacetBuckets(
  buckets: OrganismGenusFacet[],
): OrganismGenusFacet[] {
  const groups = new Map<string, BucketGroup>();
  for (const bucket of buckets) {
    const name = collapseWhitespace(bucket.name);
    const key = name.toLowerCase();
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        name,
        largestCount: bucket.count,
        total: bucket.count,
      });
      continue;
    }
    group.total += bucket.count;
    if (bucket.count > group.largestCount) {
      group.name = name;
      group.largestCount = bucket.count;
    }
  }
  return [...groups.values()]
    .map((group) => ({ name: group.name, count: group.total }))
    .sort((a, b) => b.count - a.count);
}
