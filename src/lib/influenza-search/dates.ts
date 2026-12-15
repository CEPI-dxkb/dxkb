/**
 * TEMPORARY stubs: Task 3 replaces this file with the real date and advanced-row
 * clauses. The signatures are final; `build-query.ts` already calls them in the
 * legacy filter order, so each returns `undefined` (no clause) until then.
 */
import type { FluAdvancedRow } from "./types";

// Task 3 replaces this stub
export function collectionDateClause(
  _from: string,
  _to: string,
  _fullOnly: boolean,
): string | undefined {
  return undefined;
}

// Task 3 replaces this stub
export function submissionDateClause(_from: string, _to: string): string | undefined {
  return undefined;
}

// Task 3 replaces this stub
export function advancedRowClause(_row: FluAdvancedRow): string | undefined {
  return undefined;
}
