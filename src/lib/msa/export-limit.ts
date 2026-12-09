import { formatInteger } from "@/lib/number-format";

/**
 * Most cells (rows x columns) "Export SVG > Entire alignment" will write. The
 * library draws one SVG element per cell: 300 x 2000 (600,000 cells) measured a
 * 77 MB file and 2.6 s, which a browser tab cannot be expected to save.
 */
export const entireExportCellBudget = 250_000;

/** Why "Entire alignment" is unavailable for an alignment of this size, or `null` when it is within the budget. */
export function entireExportDisabledReason(
  sequenceCount: number,
  columnCount: number,
): string | null {
  const cells = sequenceCount * columnCount;
  return cells > entireExportCellBudget
    ? `Too large to export as one SVG (${formatInteger(cells)} cells). Export the current view instead.`
    : null;
}
