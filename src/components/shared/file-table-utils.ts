import type { Row, RowData } from "@tanstack/react-table";
import type { FileTableFeatures } from "./file-table";

/**
 * Use this rather than `row.getVisibleCells()` alone: the React Compiler caches a row's cells on
 * this call's arguments. `row` survives a column reorder and new column definitions, so pass
 * whichever can change.
 */
export function orderedCells<T extends RowData>(
  row: Row<FileTableFeatures, T>,
  columnOrder: string[],
  _columns?: unknown,
) {
  const cells = new Map(
    row.getVisibleCells().map((cell) => [cell.column.id, cell]),
  );
  return columnOrder.flatMap((id) => cells.get(id) ?? []);
}
