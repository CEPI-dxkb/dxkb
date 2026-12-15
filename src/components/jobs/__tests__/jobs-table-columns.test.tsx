import { renderHook } from "@testing-library/react";
import { useJobsColumns } from "../jobs-table-columns";

describe("useJobsColumns", () => {
  // New column definitions make TanStack rebuild its column model and every row's cells; the same array lets a sort
  // change or a row click (each re-renders the page) reuse them.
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
