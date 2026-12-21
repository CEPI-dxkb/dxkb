import { clearAccountCaches, registerAccountCacheClear } from "../account-caches";

describe("account caches", () => {
  it("clears every registered cache on an account change", () => {
    const first = vi.fn();
    const second = vi.fn();
    registerAccountCacheClear(first);
    registerAccountCacheClear(second);

    clearAccountCaches();

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it("hands every registered clear the options it was called with", () => {
    const clear = vi.fn();
    registerAccountCacheClear(clear);

    clearAccountCaches({ signingOut: true });
    clearAccountCaches();

    expect(clear).toHaveBeenNthCalledWith(1, { signingOut: true });
    expect(clear).toHaveBeenNthCalledWith(2, {});
  });
});
