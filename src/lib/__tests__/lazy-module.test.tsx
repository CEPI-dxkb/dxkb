import { renderToString } from "react-dom/server";
import { act, renderHook } from "@testing-library/react";
import { lazyModule } from "../lazy-module";

interface FakeModule {
  name: string;
}

const fakeModule: FakeModule = { name: "virtualizer" };

describe("lazyModule", () => {
  it("loads once, shares that load between every preload, and hands the module to its readers", async () => {
    const load = vi.fn(() => Promise.resolve(fakeModule));
    const lazy = lazyModule(load);
    const { result } = renderHook(() => lazy.useLoad());
    expect(result.current).toEqual({ module: null, error: undefined, retrying: false });
    expect(load).not.toHaveBeenCalled();

    const first = lazy.preload();
    expect(lazy.preload()).toBe(first);
    await act(async () => {
      await first;
    });

    expect(result.current).toEqual({ module: fakeModule, error: undefined, retrying: false });
    await lazy.preload();
    expect(load).toHaveBeenCalledTimes(1);
    // A reader that mounts after the load has the module from its first render.
    const later = renderHook(() => lazy.useLoad());
    expect(later.result.current.module).toBe(fakeModule);
  });

  it("records a failed load without rejecting, and the next preload tries again", async () => {
    const chunkError = new Error("Failed to load chunk 123");
    const load = vi
      .fn<() => Promise<FakeModule>>()
      .mockRejectedValueOnce(chunkError)
      .mockResolvedValueOnce(fakeModule);
    const lazy = lazyModule(load);
    const { result } = renderHook(() => lazy.useLoad());

    await act(async () => {
      await expect(lazy.preload()).resolves.toBeUndefined();
    });
    expect(result.current).toEqual({ module: null, error: chunkError, retrying: false });

    await act(async () => {
      await lazy.preload();
    });
    expect(load).toHaveBeenCalledTimes(2);
    // The success replaces the error.
    expect(result.current).toEqual({ module: fakeModule, error: undefined, retrying: false });
  });

  it("keeps a failed load's error while the next load runs, marked as retrying, until it settles", async () => {
    const chunkError = new Error("Failed to load chunk 123");
    const secondError = new Error("Failed to load chunk 124");
    let finishRetry: (module: FakeModule) => void = () => undefined;
    const load = vi
      .fn<() => Promise<FakeModule>>()
      .mockRejectedValueOnce(chunkError)
      .mockRejectedValueOnce(secondError)
      .mockImplementationOnce(
        () =>
          new Promise<FakeModule>((resolve) => {
            finishRetry = resolve;
          }),
      );
    const lazy = lazyModule(load);
    const { result } = renderHook(() => lazy.useLoad());

    await act(async () => {
      await lazy.preload();
    });
    expect(result.current).toEqual({
      module: null,
      error: chunkError,
      retrying: false,
    });

    // A retry that fails again swaps the error and drops the flag.
    let retry: Promise<void> = Promise.resolve();
    act(() => {
      retry = lazy.preload();
    });
    expect(result.current).toEqual({
      module: null,
      error: chunkError,
      retrying: true,
    });
    // A second press while it runs shares it.
    expect(lazy.preload()).toBe(retry);
    await act(async () => {
      await retry;
    });
    expect(result.current).toEqual({
      module: null,
      error: secondError,
      retrying: false,
    });

    act(() => {
      retry = lazy.preload();
    });
    expect(result.current.retrying).toBe(true);
    await act(async () => {
      finishRetry(fakeModule);
      await retry;
    });
    expect(result.current).toEqual({
      module: fakeModule,
      error: undefined,
      retrying: false,
    });
  });

  it("notifies every reader of each outcome, and none that has unmounted", async () => {
    const load = vi
      .fn<() => Promise<FakeModule>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk 123"))
      .mockResolvedValueOnce(fakeModule);
    const lazy = lazyModule(load);
    const renders = { first: 0, second: 0, gone: 0 };
    const first = renderHook(() => {
      renders.first += 1;
      return lazy.useLoad();
    });
    const second = renderHook(() => {
      renders.second += 1;
      return lazy.useLoad();
    });
    const gone = renderHook(() => {
      renders.gone += 1;
      return lazy.useLoad();
    });
    gone.unmount();
    const before = { ...renders };

    await act(async () => {
      await lazy.preload();
    });
    expect(first.result.current.error).toBeInstanceOf(Error);
    expect(second.result.current.error).toBeInstanceOf(Error);

    await act(async () => {
      await lazy.preload();
    });
    expect(first.result.current.module).toBe(fakeModule);
    expect(second.result.current.module).toBe(fakeModule);
    expect(renders.first).toBeGreaterThan(before.first);
    expect(renders.second).toBeGreaterThan(before.second);
    expect(renders.gone).toBe(before.gone);
  });

  it("reads nothing on the server whatever has loaded, so a hydrating client's first render matches", async () => {
    const lazy = lazyModule(() => Promise.resolve(fakeModule));
    await lazy.preload();

    function Reader() {
      const { module } = lazy.useLoad();
      return <span>{module ? module.name : "not loaded"}</span>;
    }

    expect(renderToString(<Reader />)).toContain("not loaded");
  });
});
