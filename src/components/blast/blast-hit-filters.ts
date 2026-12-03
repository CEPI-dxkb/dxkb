// The Hits view's keyword and Filters, applied to the hits already loaded: a BLAST result is one file in the browser,
// so there is no server to ask. The shapes are the collection toolbar's own (`ResourceCollectionFacet` definitions,
// `ResourceFacets` buckets, `CollectionState["filters"]`), so `ResourceFilterBar` draws them unchanged.
//
// Only filters that are honest for a hit: the query it answers, the genome and product the Data API lookup named
// (counted once the lookup is in), and identity and E value in fixed bands, since a facet lists values and both are
// continuous. A facet's counts leave its own filter out, as the server facets do, so a second value stays pickable.

import type { BlastTableRow } from "@/components/blast/blast-hits-table";
import type { ResourceCollectionFacet } from "@/components/views/resource-collection";
import type { ResourceFacets } from "@/hooks/views/use-resource-collection";
import type { FacetBucket } from "@/lib/data-api/types";

/** Facet field -> the values picked for it; a field with no values (or none at all) does not narrow. */
export type HitFilters = Record<string, string[]>;

export const hitFacetDefinitions: readonly ResourceCollectionFacet[] = [
  { field: "queryId", label: "Query" },
  { field: "genomeName", label: "Genome" },
  { field: "product", label: "Product" },
  { field: "identity", label: "Identity" },
  { field: "evalue", label: "E value" },
];

/** Facets that read a name the Data API lookup gives, so they wait for it. */
export const lookedUpFacetFields: ReadonlySet<string> = new Set([
  "genomeName",
  "product",
]);

/** Best first; a band takes a hit whose identity, rounded down, is at least `min`. */
const identityBands: readonly { label: string; min: number }[] = [
  { label: "100%", min: 100 },
  { label: "95–99%", min: 95 },
  { label: "90–94%", min: 90 },
  { label: "80–89%", min: 80 },
  { label: "Below 80%", min: Number.NEGATIVE_INFINITY },
];

/** Best first; a band takes a hit whose E value is strictly below `below`, so each lower bound is inclusive. */
const evalueBands: readonly { label: string; below: number }[] = [
  { label: "0", below: Number.MIN_VALUE },
  { label: "Below 1e-100", below: 1e-100 },
  { label: "1e-100 to 1e-50", below: 1e-50 },
  { label: "1e-50 to 1e-10", below: 1e-10 },
  { label: "1e-10 or more", below: Number.POSITIVE_INFINITY },
];

/** Bands keep their own order (best first); other values list by count, as the server's facets do. */
const bandOrder: Partial<Record<string, readonly string[]>> = {
  identity: identityBands.map((band) => band.label),
  evalue: evalueBands.map((band) => band.label),
};

/** A percentage that is not a number (NaN) falls to the lowest band. */
function identityBand(percent: number): string {
  const floored = Math.floor(percent);
  return (
    identityBands.find((band) => floored >= band.min)?.label ??
    identityBands[identityBands.length - 1].label
  );
}

/** An E value that is not a number (NaN) or is infinite falls to the highest band. */
function evalueBand(evalue: number): string {
  return (
    evalueBands.find((band) => evalue < band.below)?.label ??
    evalueBands[evalueBands.length - 1].label
  );
}

/** A row's value under a facet; "" is a real bucket (no name known), which the toolbar shows as "(empty)". */
function facetValue(row: BlastTableRow, field: string): string {
  switch (field) {
    case "queryId":
      return row.queryId;
    case "genomeName":
      return row.genomeName ?? "";
    case "product":
      return row.product ?? "";
    case "identity":
      return identityBand(row.identityPercent);
    case "evalue":
      return evalueBand(row.evalue);
    default:
      return "";
  }
}

/** The text a keyword is matched against: every name and id a row shows (not its scores). */
function keywordText(row: BlastTableRow): string {
  return [
    row.queryId,
    row.subjectId,
    row.genomeId,
    row.genomeName,
    row.product,
    row.gene,
    row.refseqLocusTag,
  ]
    .filter((value) => value !== null)
    .join("\n")
    .toLowerCase();
}

/** `keyword` is already normalized (`normalizeKeyword`). */
function matchesKeyword(row: BlastTableRow, keyword: string): boolean {
  return keyword === "" || keywordText(row).includes(keyword);
}

/** Every picked field must hold one of its values; `skipField` leaves one field's filter out. */
function matchesFilters(
  row: BlastTableRow,
  filters: HitFilters,
  skipField?: string,
): boolean {
  return Object.entries(filters).every(
    ([field, values]) =>
      field === skipField ||
      values.length === 0 ||
      values.includes(facetValue(row, field)),
  );
}

/** A keyword as it is matched: trimmed and lower-cased. Blank means no keyword. */
export function normalizeKeyword(keyword: string): string {
  return keyword.trim().toLowerCase();
}

/** The rows the keyword and every filter keep, in table order. */
export function filterHitRows(
  rows: readonly BlastTableRow[],
  keyword: string,
  filters: HitFilters,
): BlastTableRow[] {
  const normalized = normalizeKeyword(keyword);
  return rows.filter(
    (row) => matchesKeyword(row, normalized) && matchesFilters(row, filters),
  );
}

function sortBuckets(field: string, counts: Map<string, number>): FacetBucket[] {
  const buckets = [...counts].map(([value, count]) => ({ value, count }));
  const order = bandOrder[field];
  if (order) {
    return buckets.sort(
      (left, right) => order.indexOf(left.value) - order.indexOf(right.value),
    );
  }
  return buckets.sort(
    (left, right) =>
      right.count - left.count || left.value.localeCompare(right.value),
  );
}

/** Each facet's buckets over the rows the keyword and the other facets keep. */
export function hitFacets(
  rows: readonly BlastTableRow[],
  keyword: string,
  filters: HitFilters,
): ResourceFacets {
  const normalized = normalizeKeyword(keyword);
  const keywordRows = rows.filter((row) => matchesKeyword(row, normalized));
  const facets: ResourceFacets = {};
  for (const { field } of hitFacetDefinitions) {
    const counts = new Map<string, number>();
    for (const row of keywordRows) {
      if (!matchesFilters(row, filters, field)) continue;
      const value = facetValue(row, field);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    facets[field] = sortBuckets(field, counts);
  }
  return facets;
}
