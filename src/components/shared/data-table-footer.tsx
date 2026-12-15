import { GridFooter, GridFooterSummary, GridPager } from "./grid/grid-footer";
import { formatInteger } from "@/lib/number-format";
import type { DataTableInstance } from "./data-table";

function getPageRange(
  pageIndex: number,
  pageSize: number,
  totalItems: number,
  dataLength: number,
  isLoading: boolean,
) {
  if (totalItems === 0) return { start: 0, end: 0 };
  const start = pageIndex * pageSize + 1;
  if (isLoading) {
    return { start, end: Math.min(start + pageSize - 1, totalItems) };
  }
  return {
    start,
    end: dataLength > 0 ? Math.min(start + dataLength - 1, totalItems) : 0,
  };
}

interface DataTableFooterProps {
  table: DataTableInstance;
  resource: string;
  totalItems: number;
  dataLength: number;
  isLoading: boolean;
  isAllPagesSelected: boolean;
  totalSelectedCount?: number;
  errorMessage?: string;
}

export function DataTableFooter({
  table,
  resource,
  totalItems,
  dataLength,
  isLoading,
  isAllPagesSelected,
  totalSelectedCount,
  errorMessage,
}: DataTableFooterProps) {
  // Extracted out of useDataTableContent ("use no memo"): the compiler would
  // otherwise key this on `table` identity alone, which is only unstable by
  // accident (see the useTable call in data-table.tsx).
  "use no memo";

  const { pageIndex, pageSize } = table.state.pagination;
  const { start, end } = getPageRange(
    pageIndex,
    pageSize,
    totalItems,
    dataLength,
    isLoading,
  );
  const selectedCount = isAllPagesSelected
    ? totalItems
    : (totalSelectedCount ?? Object.keys(table.state.rowSelection).length);
  // Loading with nothing counted yet is a first read, not an empty result.
  const isCounting = isLoading && totalItems === 0;
  // A failed read with nothing to show is not an empty result.
  const isUnavailable = Boolean(errorMessage) && dataLength === 0;
  let state: "loading" | "error" | "ready" = "ready";
  if (isCounting) state = "loading";
  else if (isUnavailable) state = "error";

  return (
    <GridFooter
      summary={
        <GridFooterSummary
          state={state}
          from={start}
          to={end}
          total={totalItems}
          noun={{ one: "result", many: "results" }}
        />
      }
      selection={
        selectedCount > 0 ? (
          <span className="font-semibold text-info">
            {isAllPagesSelected
              ? `All ${formatInteger(totalItems)} results selected`
              : `${formatInteger(selectedCount)} selected`}
          </span>
        ) : undefined
      }
      pager={
        <GridPager
          page={pageIndex + 1}
          pageCount={table.getPageCount()}
          onPage={(page) => {
            table.setPageIndex(page - 1);
          }}
          label={`${resource} results pagination`}
        />
      }
    />
  );
}
