import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatInteger } from "@/lib/number-format";

interface GridFooterProps {
  /** The count line: a `GridFooterSummary`. */
  summary: ReactNode;
  /** The selection read-out beside the count (`GridSelectAllButton`, a count). */
  selection?: ReactNode;
  /** Mode read-outs after the selection (status chips). */
  start?: ReactNode;
  /** Controls before the pager, pushed to the right edge (`GridUpdatedButton`, `GridPageSizeSelect`). */
  end?: ReactNode;
  /** The `GridPager`. */
  pager?: ReactNode;
}

/**
 * The strip along the bottom of a grid card. It is layout only: it renders
 * whatever parts it is given, so a caller that hides `DataTable`'s own footer
 * still shows the error state through `GridFooterSummary`.
 */
export function GridFooter({
  summary,
  selection,
  start,
  end,
  pager,
}: GridFooterProps) {
  return (
    <div className="@container z-10 flex min-h-9 w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-muted px-2 py-0.5 text-xs shadow-sm">
      <div className="flex shrink-0 flex-col">
        {summary}
        {selection}
      </div>
      {start}
      <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-1">
        {end}
        {pager}
      </div>
    </div>
  );
}

/**
 * A grid's one body row while its read has failed and it holds no rows, beside the footer's
 * "Results unavailable" (`GridFooterSummary`); the upstream message is shown once, in the card's
 * Alert. The collection tables and the Jobs list share it.
 */
export const gridTableErrorMessage = "Results could not be loaded.";

interface GridFooterSummaryProps {
  state: "loading" | "error" | "ready";
  /** The first row on screen, 1-based; 0 when none. */
  from: number;
  to: number;
  total: number;
  /**
   * `one` is reserved for the unpaged count ("1 epitope") that the collection
   * footer adds; the paged "Showing a-b of N" line always uses `many`.
   */
  noun: { one: string; many: string };
}

/**
 * The count line. A first read is "Loading …", and a failed read is "Results
 * unavailable", never "Showing 0-0 of 0 results", which would read as a zero
 * state.
 */
export function GridFooterSummary({
  state,
  from,
  to,
  total,
  noun,
}: GridFooterSummaryProps) {
  let text: string;
  if (state === "error") text = "Results unavailable";
  else if (state === "loading") text = `Loading ${noun.many}…`;
  else
    text = `Showing ${formatInteger(from)}-${formatInteger(to)} of ${formatInteger(total)} ${noun.many}`;
  return <span className="tabular-nums">{text}</span>;
}

interface GridSelectionCountProps {
  /** The rows selected; `null` leaves the count out (an across-pages read-out says it instead). */
  count: number | null;
  /** What follows the count: `GridSelectAllButton`, a "Clear selection" link. */
  children?: ReactNode;
}

/** The footer's selection read-out ("12 selected"), for `GridFooter`'s `selection` slot. */
export function GridSelectionCount({ count, children }: GridSelectionCountProps) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 font-semibold text-info">
      {count === null ? null : <span>{formatInteger(count)} selected</span>}
      {children}
    </span>
  );
}

interface GridSelectAllButtonProps {
  /** Rows on the current page, not the page count (unlike `GridPager`). */
  pageCount: number;
  total: number;
  allSelected: boolean;
  /** Plural noun: "epitopes". */
  noun: string;
  onSelectAll: () => void;
  onClear: () => void;
}

/**
 * Offers the across-pages selection once the page is full and more rows
 * exist; once taken, says so and offers to clear it ("All N selected · Clear
 * selection", plan §1.1).
 */
export function GridSelectAllButton({
  pageCount,
  total,
  allSelected,
  noun,
  onSelectAll,
  onClear,
}: GridSelectAllButtonProps) {
  if (allSelected) {
    return (
      <span className="flex items-center gap-1.5 font-medium text-info">
        <span>All {formatInteger(total)} selected</span>
        <Button variant="grid-link" size="text" onClick={onClear}>
          Clear selection
        </Button>
      </span>
    );
  }
  if (total <= pageCount) return null;
  return (
    <Button variant="grid-link" size="text" onClick={onSelectAll}>
      Select all {formatInteger(total)} {noun}
    </Button>
  );
}

interface GridPageSizeSelectProps {
  value: number;
  options: readonly number[];
  onChange: (size: number) => void;
}

export function GridPageSizeSelect({
  value,
  options,
  onChange,
}: GridPageSizeSelectProps) {
  const items = options.map((size) => ({
    value: String(size),
    label: `${formatInteger(size)} / page`,
  }))
  return (
    <Select
      items={items}
      value={String(value)}
      onValueChange={(next) => {
        if (next != null) onChange(Number(next));
      }}
    >
      <SelectTrigger
        aria-label="Rows per page"
        variant="surface"
        density="compact"
        size="sm"
        className="w-26"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** Page numbers to draw: the first, the last and two either side of the current. */
function visiblePages(page: number, pageCount: number) {
  const pages = new Set<number>();
  if (pageCount > 0) pages.add(1);
  for (let next = page - 2; next <= page + 2; next++) {
    if (next > 1 && next < pageCount) pages.add(next);
  }
  if (pageCount > 1) pages.add(pageCount);
  return [...pages].sort((a, b) => a - b);
}

interface GridPagerProps {
  /** The current page, 1-based. */
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** The nav's accessible name. */
  label?: string;
}

export function GridPager({
  page,
  pageCount,
  onPage,
  label = "Pagination",
}: GridPagerProps) {
  const pages = visiblePages(page, pageCount);
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-x-1">
      <Button
        onClick={() => {
          onPage(page - 1);
        }}
        disabled={page <= 1}
        aria-label="Prev page"
        variant="pager-step"
        size="xs"
      >
        Prev
      </Button>
      {pages.map((number, index) => {
        const previous = index > 0 ? pages[index - 1] : undefined;
        return (
          <span key={number} className="flex items-center gap-x-1">
            {previous !== undefined && number - previous > 1 && (
              <span className="text-muted-foreground">...</span>
            )}
            <Button
              onClick={() => {
                onPage(number);
              }}
              variant="pager"
              size="xs"
              aria-current={number === page ? "page" : undefined}
            >
              {formatInteger(number)}
            </Button>
          </span>
        );
      })}
      <Button
        onClick={() => {
          onPage(page + 1);
        }}
        disabled={page >= pageCount}
        aria-label="Next page"
        variant="pager-step"
        size="xs"
      >
        Next
      </Button>
    </nav>
  );
}
