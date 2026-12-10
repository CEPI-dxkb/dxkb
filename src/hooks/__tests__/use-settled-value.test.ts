import { act, renderHook } from "@testing-library/react";
import { useSettledValue } from "@/hooks/use-settled-value";

it("returns a value only after it stops changing", () => {
  vi.useFakeTimers();
  const { result, rerender } = renderHook(
    ({ v }) => useSettledValue(v, 200),
    { initialProps: { v: "a" } },
  );
  rerender({ v: "b" });
  act(() => {
    vi.advanceTimersByTime(100);
  });
  rerender({ v: "c" });
  act(() => {
    vi.advanceTimersByTime(150);
  });
  expect(result.current).toBe("a");
  act(() => {
    vi.advanceTimersByTime(60);
  });
  expect(result.current).toBe("c");
  vi.useRealTimers();
});
