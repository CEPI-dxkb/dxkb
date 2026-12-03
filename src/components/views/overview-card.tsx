import type { ReactNode } from "react";
import { formatNumber, type NumberFormat } from "@/lib/number-format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatOverviewValue,
  isOverviewValueAvailable,
} from "./overview-value-policy";

export interface OverviewCardProps {
  title: string;
  children: ReactNode;
}

export function OverviewCard({ title, children }: OverviewCardProps) {
  return (
    <Card className="gap-3 py-3">
      <CardHeader className="px-3">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-3">{children}</CardContent>
    </Card>
  );
}

export interface OverviewFieldProps {
  label: string;
  value?: unknown;
  available?: boolean;
  className?: string;
  /** Writes a number with separators, as GC content, or as an e-value. */
  format?: NumberFormat;
  children?: ReactNode;
}

export function OverviewField({
  label,
  value,
  available,
  className = "mt-0.5 wrap-break-word",
  format,
  children,
}: OverviewFieldProps) {
  const fieldAvailable = available ?? isOverviewValueAvailable(value);
  if (!fieldAvailable) return null;
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className={className}>
        {children ??
          (format && !Array.isArray(value)
            ? formatNumber(format, value)
            : formatOverviewValue(value))}
      </dd>
    </div>
  );
}
