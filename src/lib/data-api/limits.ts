/**
 * Pure Data API limits and identifier checks shared with browser helpers (such as
 * `selected-rows.ts`) so client bundles never import the server zod
 * validators in `./validation`.
 */
export const pageSize = 200;
export const maxSelectedRows = 500;
export const maxFields = 200;
export const maxIdentifierLength = 1_000;

export function isDataApiIdentifier(value: string): boolean {
  return value.length > 0 && value.length <= maxIdentifierLength;
}

/** A positive integer id as digits, leading zeros allowed (`taxon_id`, `exp_id`). */
export const positiveIntegerIdPattern = /^(?=.*[1-9])\d+$/;

/** The Data API's ceiling on the values of one `in(...)` clause. */
export const maxRqlInValues = 500;
