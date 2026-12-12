import type { ReactNode } from "react";
import { formatDate } from "@/lib/services/workspace/helpers";
import { formatNumber, type NumberFormat } from "@/lib/number-format";

export interface DetailField {
  label: string;
  value: unknown;
  /** `"date"`, or a `NumberFormat` (separators, GC content, e-value) for a number. */
  format?: "date" | NumberFormat;
  render?: () => ReactNode;
}

/** Whether a field has a value to show (an empty string counts as none). */
export function hasDetailFieldValue({ value }: DetailField): boolean {
  return value !== undefined && value !== null && value !== "";
}

/** A field's value as shown: its `render`, a formatted date or number, or the value as text. */
export function detailFieldDisplay({
  value,
  format,
  render,
}: DetailField): ReactNode {
  if (render) return render();
  if (format === "date" && typeof value === "string") return formatDate(value);
  if (format && format !== "date" && !Array.isArray(value)) {
    return formatNumber(format, value);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return formatDate(value);
  }
  return String(value);
}

export function DetailKeyValueTable({ fields }: { fields: DetailField[] }) {
  const visibleFields = fields.filter(hasDetailFieldValue);

  if (visibleFields.length === 0) {
    return (
      <p className="px-2 py-1 text-xs text-muted-foreground italic">
        None available
      </p>
    );
  }

  return (
    <table className="w-full">
      <tbody>
        {visibleFields.map((field) => {
          const { label } = field;
          const display = detailFieldDisplay(field);
          return (
            <tr key={label} className="border-b last:border-b-0">
              <td className="w-2/5 px-3 py-1.5 align-top text-xs font-medium text-muted-foreground">
                {label}
              </td>
              <td className="px-3 py-1.5 align-top text-xs break-all">
                {display}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
