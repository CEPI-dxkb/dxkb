import { act, renderHook } from "@testing-library/react";

import { useRetryKeepingError } from "../use-retry-keeping-error";

interface Props {
  error: unknown;
  isFetching: boolean;
  identity: string;
}

function controlledRefetch() {
  let answer: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    answer = resolve;
  });
  return {
    promise,
    answer: async () => {
      await act(async () => {
        answer();
        await promise;
      });
    },
  };
}

function renderRetry(initial: Props, refetch: () => unknown) {
  return renderHook(
    ({ error, isFetching, identity }: Props) =>
      useRetryKeepingError({ error, isFetching, refetch }, identity),
    { initialProps: initial },
  );
}

const firstError = new Error("The Workspace did not answer.");

describe("useRetryKeepingError", () => {
  it("holds the error, retrying, from Retry until the query answers", () => {
    const refetch = vi.fn(() => undefined);
    const { result, rerender } = renderRetry(
      { error: firstError, isFetching: false, identity: "a" },
      refetch,
    );

    act(() => {
      result.current.retry();
    });
    expect(refetch).toHaveBeenCalledTimes(1);
    rerender({ error: null, isFetching: true, identity: "a" });
    expect(result.current).toMatchObject({ error: firstError, retrying: true });

    rerender({ error: null, isFetching: false, identity: "a" });
    expect(result.current).toMatchObject({ error: null, retrying: false });
  });

  it("keeps the error and the busy Retry while the retry is paused offline", async () => {
    const attempt = controlledRefetch();
    const { result, rerender } = renderRetry(
      { error: firstError, isFetching: false, identity: "a" },
      () => attempt.promise,
    );

    act(() => {
      result.current.retry();
    });
    rerender({ error: null, isFetching: false, identity: "a" });
    expect(result.current.retrying).toBe(true);
    expect(result.current.error).toBe(firstError);

    await attempt.answer();
    rerender({ error: null, isFetching: false, identity: "a" });
    expect(result.current).toMatchObject({ error: null, retrying: false });
  });

  it("shows the new error once a retry fails again", async () => {
    const attempt = controlledRefetch();
    const { result, rerender } = renderRetry(
      { error: firstError, isFetching: false, identity: "a" },
      () => attempt.promise,
    );
    act(() => {
      result.current.retry();
    });
    rerender({ error: null, isFetching: true, identity: "a" });

    const secondError = new Error("The Workspace timed out.");
    await attempt.answer();
    rerender({ error: secondError, isFetching: false, identity: "a" });

    expect(result.current).toMatchObject({ error: secondError, retrying: false });
  });

  it("drops a pending retry as soon as the identity changes", () => {
    const attempt = controlledRefetch();
    const { result, rerender } = renderRetry(
      { error: firstError, isFetching: false, identity: "a" },
      () => attempt.promise,
    );
    act(() => {
      result.current.retry();
    });
    rerender({ error: null, isFetching: true, identity: "a" });
    expect(result.current.retrying).toBe(true);

    rerender({ error: null, isFetching: true, identity: "b" });

    expect(result.current).toMatchObject({ error: null, retrying: false });
  });

  it("does not let an earlier retry's answer settle a later retry", async () => {
    const first = controlledRefetch();
    const second = controlledRefetch();
    const refetch = vi
      .fn<() => Promise<void>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result, rerender } = renderRetry(
      { error: firstError, isFetching: false, identity: "a" },
      refetch,
    );
    act(() => {
      result.current.retry();
    });
    act(() => {
      result.current.retry();
    });
    expect(refetch).toHaveBeenCalledTimes(2);

    await first.answer();
    rerender({ error: null, isFetching: false, identity: "a" });

    expect(result.current).toMatchObject({ error: firstError, retrying: true });

    await second.answer();
    rerender({ error: null, isFetching: false, identity: "a" });
    expect(result.current).toMatchObject({ error: null, retrying: false });
  });
});
