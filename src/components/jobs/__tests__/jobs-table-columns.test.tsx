import { renderHook } from "@testing-library/react";
import { useJobsColumns } from "../jobs-table-columns";

describe("useJobsColumns", () => {
  // TanStack's `flexRender` mounts each `cell` as a component, so new columns on a render remount every cell; the
  // first click of a double-click (which selects the row and re-renders) would then swallow the second.
  it("returns the same column definitions on every render, whatever the sort", () => {
    const onSortChange = vi.fn();
    const { result, rerender } = renderHook(
      ({ direction }: { direction: "asc" | "desc" }) =>
        useJobsColumns({ field: "submit_time", direction }, onSortChange),
      { initialProps: { direction: "desc" } },
    );
    const first = result.current.columns;

    rerender({ direction: "asc" });

    expect(result.current.columns).toBe(first);
    expect(result.current.columns[0].cell).toBe(first[0].cell);
  });

  it("flips the direction of the sorted field and sorts a new field ascending", () => {
    const onSortChange = vi.fn();
    const { result } = renderHook(() =>
      useJobsColumns({ field: "status", direction: "asc" }, onSortChange),
    );

    result.current.handleSort("status");
    result.current.handleSort("app");

    expect(onSortChange.mock.calls).toEqual([
      [{ field: "status", direction: "desc" }],
      [{ field: "app", direction: "asc" }],
    ]);
  });
});
