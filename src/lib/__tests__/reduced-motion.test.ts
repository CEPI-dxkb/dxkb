import { prefersReducedMotion, reducedMotionQuery } from "../reduced-motion";

describe("prefersReducedMotion", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("is false when the browser has no matchMedia", () => {
    Reflect.deleteProperty(window, "matchMedia");
    expect(prefersReducedMotion()).toBe(false);
  });

  it("follows the prefers-reduced-motion media query", () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query === reducedMotionQuery,
    }));
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: matchMedia,
    });
    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  });
});
