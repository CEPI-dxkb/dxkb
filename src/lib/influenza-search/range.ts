import { escapeRqlValue, rqlAnd } from "@/lib/views/rql";

/**
 * An inclusive range on `field`, as RQL: the Data API inverts the ordered operators (`gt`/`lt` inclusive, `ge`/`le` exclusive), so the lower bound is `gt` and the upper `lt`.
 * A missing bound writes no clause, never `*`, which `validateRql` accepts only for `eq` and `ne`.
 */
export function rangeClause(field: string, lo?: string, hi?: string): string | undefined {
  const clauses = rangeBounds(field, lo, hi);
  return clauses.length === 0 ? undefined : rqlAnd(...clauses);
}

/**
 * `rangeClause`'s bound clauses, not yet AND-ed (zero, one or two), for a caller that ANDs them into a clause of its own.
 * A bound arrives already percent-encoded (a datetime's `:` as `%3A`); only `, ( )` are escaped here.
 */
export function rangeBounds(field: string, lo?: string, hi?: string): string[] {
  const clauses: string[] = [];
  const lower = lo?.trim() ?? "";
  const upper = hi?.trim() ?? "";
  if (lower !== "") clauses.push(`gt(${field},${escapeRqlValue(lower)})`);
  if (upper !== "") clauses.push(`lt(${field},${escapeRqlValue(upper)})`);
  return clauses;
}
