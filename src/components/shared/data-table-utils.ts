import { formatNumber, type NumberFormat } from "@/lib/number-format";

/**
 * What a cell shows. `format` (a column's `NumberFormat`) writes a count with
 * separators, GC content to 2 decimals or an e-value in scientific notation;
 * sorting and exports keep the stored value.
 */
export function formatCellValue(
  value: unknown,
  format?: NumberFormat,
): unknown {
  if (format && value !== undefined && value !== null && value !== "") {
    return Array.isArray(value)
      ? value.map((item) => formatNumber(format, item)).join(", ")
      : formatNumber(format, value);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    return `${String(date.getDate()).padStart(2, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getFullYear())}`;
  }
  if (Array.isArray(value)) return value.join(", ");
  return value;
}

/**
 * Room a header cell needs beside its label: the cell's `px-2`, the sort
 * pill's border, `px-1.5`, icon and gap, and the label's `pr-0.5`.
 */
export const headerChromeWidth = 50;

/**
 * A first guess at a column's width from its header: the whole label on one
 * line, since the sort pill truncates rather than wraps.
 */
export function estimateHeaderWidth(label: string): number {
  return Math.min(
    Math.max(label.trim().length * 7 + headerChromeWidth, 60),
    250,
  );
}
