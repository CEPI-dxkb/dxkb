"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { pageSizeOptions } from "@/lib/jobs/constants";
import type { StatusReadCap } from "@/lib/jobs/status-groups";
import { formatInteger } from "@/lib/number-format";

const pageSizeItems = pageSizeOptions.map((size) => ({
  value: String(size),
  label: String(size),
}));

/**
 * While the list has not loaded (or failed with nothing to show), `totalTasks` is a placeholder 0,
 * not "No jobs found".
 */
export type JobsListStatus = "loading" | "error" | "ready";

interface JobsPaginationProps {
  status?: JobsListStatus;
  offset: number;
  limit: number;
  totalOnPage: number;
  /** The list's length, which the range and the page count come from (BV-BRC's jobs and the merged-in runs). */
  totalTasks: number;
  /**
   * A Status filter's read cap (`readCapFor`): the pages stop at its rows, and a longer list says so,
   * with the cap's advice, in place of the range.
   */
  readCap?: Pick<StatusReadCap, "rows" | "footerAdvice">;
  onPrevious: () => void;
  onNext: () => void;
  onPageSizeChange: (size: number) => void;
  onPageChange: (page: number) => void;
}

function getPageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages: (number | "ellipsis")[] = [1];

  if (current > 4) {
    pages.push("ellipsis");
  }

  const start = Math.max(2, current - 2);
  const end = Math.min(total - 1, current + 2);

  for (let i = start; i <= end; i++) {
    pages.push(i);
  }

  if (current < total - 3) {
    pages.push("ellipsis");
  }

  pages.push(total);

  return pages;
}

function rangeSummary(
  status: JobsListStatus,
  start: number,
  totalOnPage: number,
  total: number,
  readCap: JobsPaginationProps["readCap"],
) {
  if (status === "loading") return "Loading jobs…";
  if (status === "error") return null;
  if (total === 0) return "No jobs found";
  if (readCap !== undefined && total > readCap.rows) {
    return `Showing the first ${formatInteger(readCap.rows)} of ${formatInteger(total)} jobs. ${readCap.footerAdvice}`;
  }
  return (
    <>
      Showing {formatInteger(start + 1)}
      {"\u2013"}
      {formatInteger(start + totalOnPage)} of {formatInteger(total)} jobs
    </>
  );
}

export function JobsPagination({
  status = "ready",
  offset,
  limit,
  totalOnPage,
  totalTasks,
  readCap,
  onPrevious,
  onNext,
  onPageSizeChange,
  onPageChange,
}: JobsPaginationProps) {
  const page = Math.floor(offset / limit) + 1;
  const pageable =
    readCap === undefined ? totalTasks : Math.min(totalTasks, readCap.rows);
  const totalPages = Math.max(1, Math.ceil(pageable / limit));
  const hasPrevious = offset > 0;
  const hasNext = offset + limit < pageable;
  const pageNumbers = getPageNumbers(page, totalPages);

  return (
    <div className="flex items-center justify-between p-2">
      <span className="text-xs text-muted-foreground">
        {rangeSummary(status, offset, totalOnPage, totalTasks, readCap)}
      </span>
      <div className="flex items-center gap-1">
        <Select
          items={pageSizeItems}
          value={String(limit)}
          onValueChange={(value) => {
            if (value != null) onPageSizeChange(Number(value));
          }}
        >
          <SelectTrigger
            aria-label="Items per page"
            density="compact"
            className="mr-1 h-7 w-20"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="min-w-0!">
            <SelectGroup>
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          aria-label="Previous page"
          size="icon-lg"
          onClick={onPrevious}
          disabled={!hasPrevious}
        >
          <ChevronLeft className="size-4" />
        </Button>
        {pageNumbers.map((p, i) =>
          p === "ellipsis" ? (
            <span
              key={`ellipsis-${String(i)}`}
              className="flex size-9 items-center justify-center text-sm text-muted-foreground"
            >
              ...
            </span>
          ) : (
            <Button
              key={p}
              variant={p === page ? "default" : "outline"}
              aria-label={`Page ${String(p)}`}
              aria-current={p === page ? "page" : undefined}
              size="icon-lg"
              onClick={() => { onPageChange(p); }}
            >
              {p}
            </Button>
          ),
        )}
        <Button
          variant="outline"
          aria-label="Next page"
          size="icon-lg"
          onClick={onNext}
          disabled={!hasNext}
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
