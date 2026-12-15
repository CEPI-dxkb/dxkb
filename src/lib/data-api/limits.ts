/**
 * Pure numeric Data API limits shared with browser helpers (such as
 * `selected-rows.ts`) so client bundles never import the server zod
 * validators in `./validation`.
 */
export const pageSize = 200;
export const maxSelectedRows = 500;
export const maxFields = 200;
export const maxIdentifierLength = 1_000;
