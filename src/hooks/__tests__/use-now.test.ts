import { act, renderHook } from "@testing-library/react";

import { useNow } from "@/hooks/use-now";

const start = new Date("2026-12-02T12:00:00Z").getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useNow", () => {
  it("starts at the current time", () => {
    const { result } = renderHook(() => useNow(true));

    expect(result.current).toBe(start);
  });

  it("advances once a second by default while active", () => {
    const { result } = renderHook(() => useNow(true));

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(start + 1_000);

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe(start + 3_000);
  });

  it("ticks at the interval it is given", () => {
    const { result } = renderHook(() => useNow(true, 5_000));

    act(() => {
      vi.advanceTimersByTime(4_999);
    });
    expect(result.current).toBe(start);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(start + 5_000);
  });

  it("schedules no timer while inactive and never advances", () => {
    const { result } = renderHook(() => useNow(false));

    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe(start);
  });

  it("stops ticking when it becomes inactive, and resumes when active again", () => {
    const { result, rerender } = renderHook(
      ({ active }) => useNow(active),
      { initialProps: { active: true } },
    );
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(start + 1_000);

    rerender({ active: false });
    expect(vi.getTimerCount()).toBe(0);
    const frozen = result.current;
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(frozen);

    rerender({ active: true });
    expect(vi.getTimerCount()).toBe(1);
    // The first tick back catches up to the clock: 1 s + 30 s inactive + 1 s.
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(start + 32_000);
  });

  it("stops for good at the first tick at or after stopAt", () => {
    const { result } = renderHook(() => useNow(true, 1_000, start + 2_500));

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe(start + 2_000);
    expect(vi.getTimerCount()).toBe(1);

    // This tick is the first at or after stopAt: it is the last value, and its timer is gone.
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(start + 3_000);
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current).toBe(start + 3_000);
  });

  it("stops on a tick that lands exactly on stopAt", () => {
    const { result } = renderHook(() => useNow(true, 1_000, start + 2_000));

    act(() => {
      vi.advanceTimersByTime(2_000);
    });

    expect(result.current).toBe(start + 2_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("schedules no timer when stopAt has already passed", () => {
    const { result } = renderHook(() => useNow(true, 1_000, start - 1));

    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(start);
  });

  it("keeps ticking without a stopAt", () => {
    renderHook(() => useNow(true, 1_000));

    act(() => {
      vi.advanceTimersByTime(3_600_000);
    });

    expect(vi.getTimerCount()).toBe(1);
  });

  it("clears its timer on unmount", () => {
    const { unmount } = renderHook(() => useNow(true));
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
