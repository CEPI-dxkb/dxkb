import { renderHook } from "@testing-library/react";
import { useStableRowHandlers } from "../use-stable-row-handlers";

describe("useStableRowHandlers", () => {
  it("keeps its handlers' identity and calls the latest ones passed in", () => {
    const firstClick = vi.fn();
    const latestClick = vi.fn();
    const latestCheck = vi.fn();
    const { result, rerender } = renderHook(
      (handlers: {
        onRowClick: (id: string, shift: boolean) => void;
        onCheck: (id: string) => void;
      }) => useStableRowHandlers(handlers),
      { initialProps: { onRowClick: firstClick, onCheck: vi.fn() } },
    );
    const first = result.current;

    rerender({ onRowClick: latestClick, onCheck: latestCheck });
    result.current.onRowClick("a", true);
    result.current.onCheck("b");

    expect(result.current).toBe(first);
    expect(result.current.onRowClick).toBe(first.onRowClick);
    expect(firstClick).not.toHaveBeenCalled();
    expect(latestClick).toHaveBeenCalledWith("a", true);
    expect(latestCheck).toHaveBeenCalledWith("b");
  });

  it("takes required handlers only, since every forwarder calls its handler", () => {
    // Checked by `pnpm typecheck`: an optional handler would throw when its forwarder runs.
    const optional: { onRowClick?: () => void } = {};
    // @ts-expect-error -- an optional handler is refused by the type
    renderHook(() => useStableRowHandlers(optional));
  });
});
