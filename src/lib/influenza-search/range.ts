import { escapeRqlValue, rqlAnd } from "@/lib/views/rql";

/**
 * An inclusive range on `field`, as RQL.
 *
 * The Data API inverts the ordered operators: `gt` and `lt` are INCLUSIVE and
 * `ge` and `le` are EXCLUSIVE (verified on int, Solr string and Solr date fields;
 * `gt(lo)` with `lt(hi)` matches the API's own inclusive `between(lo,hi)`). So the
 * lower bound is `gt` and the upper bound is `lt`. If BV-BRC ever fixes the
 * inversion, this is the one place to change.
 *
 * A missing bound writes no clause, never `*`: `validateRql` accepts `*` only for
 * `eq` and `ne`. A bound is an RQL value, already percent-encoded where it needs
 * to be (a datetime's `:` as `%3A`); only `, ( )` are escaped here.
 */
export function rangeClause(field: string, lo?: string, hi?: string): string | undefined {
  const clauses: string[] = [];
  const lower = lo?.trim() ?? "";
  const upper = hi?.trim() ?? "";
  if (lower !== "") clauses.push(`gt(${field},${escapeRqlValue(lower)})`);
  if (upper !== "") clauses.push(`lt(${field},${escapeRqlValue(upper)})`);
  return clauses.length === 0 ? undefined : rqlAnd(...clauses);
}
