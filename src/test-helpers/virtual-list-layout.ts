import { fireEvent } from "@testing-library/react";

/**
 * jsdom has no layout, so a TanStack Virtual list reads `clientHeight` 0 (no rows), `scrollHeight` 0
 * (scrolls capped at the top) and no `scrollTo`. This stubs all three (content height from the
 * `--list-height` property of the `[role="listbox"]` child) and fires `scroll` on `scrollTo`; call it
 * at a file's top level.
 */
export function stubVirtualListLayout(viewportHeight = 320) {
  const scrollTo = vi.fn(function scrollTo(
    this: Element,
    options: ScrollToOptions,
  ) {
    this.scrollTop = options.top ?? 0;
    fireEvent.scroll(this);
  });
  const patched = [
    [Element.prototype, "clientHeight", { get: () => viewportHeight }],
    [
      Element.prototype,
      "scrollHeight",
      {
        get(this: Element) {
          const list = this.querySelector<HTMLElement>('[role="listbox"]');
          return Number.parseFloat(
            list?.style.getPropertyValue("--list-height") ?? "0",
          );
        },
      },
    ],
    [Element.prototype, "scrollTo", { value: scrollTo }],
  ] as const;
  const originals = patched.map(([target, key]) =>
    Object.getOwnPropertyDescriptor(target, key),
  );
  const originalResizeObserver = globalThis.ResizeObserver as
    | typeof ResizeObserver
    | undefined;

  beforeAll(() => {
    for (const [target, key, descriptor] of patched) {
      Object.defineProperty(target, key, {
        configurable: true,
        ...descriptor,
      });
    }
    globalThis.ResizeObserver = class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    };
  });
  beforeEach(() => {
    scrollTo.mockClear();
  });
  afterAll(() => {
    if (originalResizeObserver) globalThis.ResizeObserver = originalResizeObserver;
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
    patched.forEach(([target, key], index) => {
      const original = originals[index];
      if (original) Object.defineProperty(target, key, original);
      else Reflect.deleteProperty(target, key);
    });
  });

  return { scrollTo };
}
