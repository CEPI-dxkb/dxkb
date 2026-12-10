import { act, fireEvent } from "@testing-library/react";

/** jsdom has no layout: stub ResizeObserver and element sizes so the real panel arithmetic runs; a group is 2 × `size`, so pick one no minSize/maxSize clamps. */
export function stubResizableGeometry(size = 500) {
  const original = {
    width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
    height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight"),
  };
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    };
    for (const property of ["offsetWidth", "offsetHeight"] as const) {
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        value: size,
      });
    }
  });
  afterAll(() => {
    if (original.width)
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", original.width);
    if (original.height)
      Object.defineProperty(HTMLElement.prototype, "offsetHeight", original.height);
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
