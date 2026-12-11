import { act, fireEvent } from "@testing-library/react";

interface StubbedObserver {
  callback: ResizeObserverCallback;
  observer: ResizeObserver;
  targets: Set<Element>;
}

const observers = new Set<StubbedObserver>();

function stubElementSize(size: number) {
  for (const property of ["offsetWidth", "offsetHeight"] as const) {
    Object.defineProperty(HTMLElement.prototype, property, {
      configurable: true,
      value: size,
    });
  }
}

/** jsdom has no layout: stub ResizeObserver and element sizes so the real panel arithmetic runs; a group is 2 × `size`, so pick one no minSize/maxSize clamps. */
export function stubResizableGeometry(size = 500) {
  const original = {
    width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
    height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight"),
  };
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      private readonly entry: StubbedObserver;
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, observer: this, targets: new Set() };
        observers.add(this.entry);
      }
      observe = (target: Element) => {
        this.entry.targets.add(target);
      };
      unobserve = (target: Element) => {
        this.entry.targets.delete(target);
      };
      disconnect = () => {
        observers.delete(this.entry);
      };
    };
    stubElementSize(size);
  });
  // `resizeResizableGroups` changes the size for one test only.
  afterEach(() => {
    stubElementSize(size);
  });
  afterAll(() => {
    observers.clear();
    if (original.width)
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", original.width);
    if (original.height)
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", original.height);
  });
}

/**
 * Stubs every element at `size` and reports a resize of each mounted panel group to the library,
 * as a container resize does (no pointer or key, so `onLayoutChanged` gets
 * `isUserInteraction: false`). Call it before `render` to start a test at another size. Needs
 * `stubResizableGeometry` in the file; the size goes back after the test.
 */
export function resizeResizableGroups(size: number) {
  stubElementSize(size);
  act(() => {
    for (const { callback, observer, targets } of observers) {
      const groups = [...targets].filter((target) =>
        target.hasAttribute("data-group"),
      );
      if (groups.length === 0) continue;
      const entries = groups.map(
        (target): ResizeObserverEntry => ({
          target,
          borderBoxSize: [{ inlineSize: size, blockSize: size }],
          contentBoxSize: [{ inlineSize: size, blockSize: size }],
          devicePixelContentBoxSize: [],
          contentRect: target.getBoundingClientRect(),
        }),
      );
      callback(entries, observer);
    }
  });
}

// react-resizable-panels writes a panel's flex-grow as its layout percentage / 100 x 1.001
// (`ks()` in its dist), so 70% is "0.7007".
const flexGrowPerPercent = 1.001 / 100;

/** Each panel's layout percentage in DOM order, read back from its inline flex-grow ("70", "0"; "" when the library writes none); pass `root` for markup that is not mounted. */
export function panelShares(root: ParentNode = document) {
  return [...root.querySelectorAll("[data-panel]")].map((panel) => {
    const flexGrow = (panel as HTMLElement).style.flexGrow;
    if (flexGrow === "") return "";
    return String(Number((Number(flexGrow) / flexGrowPerPercent).toFixed(3)));
  });
}

export function pressOnSeparator(key: string, index = 0) {
  const separator = document.querySelectorAll("[data-slot='resizable-handle']")[
    index
  ] as HTMLElement;
  act(() => {
    fireEvent.keyDown(separator, { key });
  });
}
