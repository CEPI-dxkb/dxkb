import { fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ComponentProps, type RefObject } from "react";

import { AnchoredSuggestionPortal } from "@/components/shared/anchored-suggestion-portal";

const gap = 4;
const preferredHeight = 256;

interface AnchorBox {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

function makeAnchor(box: AnchorBox) {
  const element = document.createElement("div");
  let current = box;
  element.getBoundingClientRect = () => ({
    top: current.top,
    bottom: current.bottom,
    left: current.left,
    right: current.left + current.width,
    width: current.width,
    height: current.bottom - current.top,
    x: current.left,
    y: current.top,
    toJSON: () => ({}),
  });
  document.body.appendChild(element);
  return {
    element,
    moveTo(next: AnchorBox) {
      current = next;
    },
  };
}

function readRect(ref: RefObject<HTMLDivElement | null>) {
  const style = ref.current?.style;
  const read = (name: string) =>
    Number.parseFloat(style?.getPropertyValue(name) ?? "");
  return {
    top: read("--dropdown-top"),
    bottom: read("--dropdown-bottom"),
    left: read("--dropdown-left"),
    width: read("--dropdown-width"),
    maxHeight: read("--dropdown-max-height"),
  };
}

const originalInnerHeight = window.innerHeight;

function setViewportHeight(height: number) {
  Object.defineProperty(window, "innerHeight", {
    value: height,
    writable: true,
    configurable: true,
  });
}

afterEach(() => {
  setViewportHeight(originalInnerHeight);
});

const workspaceTuning = {
  preferredHeight: 640,
  minHeight: 288,
  maxUpwardHeight: 360,
} as const;

function renderPortal({
  anchor,
  dropdownRef,
  ...props
}: Omit<ComponentProps<typeof AnchoredSuggestionPortal>, "anchorRef" | "open" | "children"> & {
  anchor: HTMLElement;
}) {
  return render(
    <AnchoredSuggestionPortal
      anchorRef={{ current: anchor }}
      dropdownRef={dropdownRef}
      open
      {...props}
    >
      <span>suggestion</span>
    </AnchoredSuggestionPortal>,
  );
}

describe("AnchoredSuggestionPortal", () => {
  it("renders below the anchor at the preferred height when space allows", () => {
    setViewportHeight(1000);
    const anchor = makeAnchor({ top: 60, bottom: 100, left: 20, width: 300 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef });

    expect(readRect(dropdownRef)).toEqual({
      top: 100 + gap,
      bottom: Number.NaN,
      left: 20,
      width: 300,
      maxHeight: preferredHeight,
    });
  });

  it("keeps the bottom edge inside the viewport when space below is just over the preferred height", () => {
    setViewportHeight(800);
    const anchor = makeAnchor({ top: 504, bottom: 544, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef });

    const rect = readRect(dropdownRef);
    expect(rect.top).toBe(544 + gap);
    expect(rect.maxHeight).toBe(252);
    expect(rect.top + rect.maxHeight).toBeLessThanOrEqual(800);
  });

  it("flips above the anchor when the space below is just under the minimum height", () => {
    setViewportHeight(800);
    const anchor = makeAnchor({ top: 600, bottom: 640, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef });

    expect(readRect(dropdownRef)).toEqual({
      top: Number.NaN,
      bottom: 800 - 600 + gap,
      left: 0,
      width: 200,
      maxHeight: 256,
    });
    expect(dropdownRef.current).toHaveClass("bottom-(--dropdown-bottom)");
    expect(dropdownRef.current).not.toHaveClass("top-(--dropdown-top)");
  });

  it("stays below the anchor when the space below is exactly the minimum height", () => {
    setViewportHeight(800);
    const anchor = makeAnchor({ top: 596, bottom: 636, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef });

    expect(readRect(dropdownRef)).toEqual({
      top: 640,
      bottom: Number.NaN,
      left: 0,
      width: 200,
      maxHeight: 160,
    });
  });

  it("never positions the flipped-up dropdown above the top of the viewport", () => {
    setViewportHeight(200);
    const anchor = makeAnchor({ top: 100, bottom: 140, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef });

    const rect = readRect(dropdownRef);
    expect(rect.bottom).toBe(200 - 100 + gap);
    expect(rect.maxHeight).toBe(96);
    expect(200 - rect.bottom - rect.maxHeight).toBeGreaterThanOrEqual(0);
  });

  it("stays below, clamped to the viewport, when neither side fits and below is larger", () => {
    setViewportHeight(300);
    const anchor = makeAnchor({ top: 60, bottom: 100, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef, ...workspaceTuning });

    expect(readRect(dropdownRef)).toMatchObject({ top: 104, maxHeight: 196 });
  });

  it("re-measures the anchor when reopened after it has moved", () => {
    // jsdom cannot observe the paint timing that motivates the layout effect,
    // so this asserts the resulting coordinates only.
    setViewportHeight(1000);
    const anchor = makeAnchor({ top: 60, bottom: 100, left: 20, width: 300 });
    const dropdownRef = createRef<HTMLDivElement>();

    const { rerender } = renderPortal({ anchor: anchor.element, dropdownRef });
    expect(readRect(dropdownRef).top).toBe(104);

    rerender(
      <AnchoredSuggestionPortal
        anchorRef={{ current: anchor.element }}
        dropdownRef={dropdownRef}
        open={false}
      >
        <span>suggestion</span>
      </AnchoredSuggestionPortal>,
    );
    expect(dropdownRef.current).toBeNull();

    anchor.moveTo({ top: 360, bottom: 400, left: 20, width: 300 });

    rerender(
      <AnchoredSuggestionPortal
        anchorRef={{ current: anchor.element }}
        dropdownRef={dropdownRef}
        open
      >
        <span>suggestion</span>
      </AnchoredSuggestionPortal>,
    );

    expect(readRect(dropdownRef).top).toBe(404);
  });

  it("caps the downward list at the preferred height and the upward list at its own cap", () => {
    setViewportHeight(1200);
    const anchor = makeAnchor({ top: 100, bottom: 140, left: 0, width: 200 });
    const dropdownRef = createRef<HTMLDivElement>();
    renderPortal({ anchor: anchor.element, dropdownRef, ...workspaceTuning });

    expect(readRect(dropdownRef)).toMatchObject({ top: 144, maxHeight: 640 });

    anchor.moveTo({ top: 1000, bottom: 1040, left: 0, width: 200 });
    fireEvent.scroll(window);

    expect(readRect(dropdownRef)).toMatchObject({ bottom: 204, maxHeight: 360 });
  });

  it("re-measures on resize while open", () => {
    setViewportHeight(1000);
    const anchor = makeAnchor({ top: 60, bottom: 100, left: 20, width: 300 });
    const dropdownRef = createRef<HTMLDivElement>();
    renderPortal({ anchor: anchor.element, dropdownRef });

    anchor.moveTo({ top: 60, bottom: 100, left: 40, width: 500 });
    fireEvent(window, new Event("resize"));

    expect(readRect(dropdownRef)).toMatchObject({ left: 40, width: 500 });
  });

  it("stacks on the popover tier by default and on the dialog tier when asked", () => {
    setViewportHeight(1000);
    const anchor = makeAnchor({ top: 60, bottom: 100, left: 20, width: 300 });
    const popoverRef = createRef<HTMLDivElement>();
    const dialogRef = createRef<HTMLDivElement>();

    renderPortal({ anchor: anchor.element, dropdownRef: popoverRef });
    renderPortal({
      anchor: anchor.element,
      dropdownRef: dialogRef,
      layer: "dialog",
      id: "picker-listbox",
      role: "listbox",
    });

    expect(popoverRef.current).toHaveClass("z-40");
    expect(popoverRef.current).not.toHaveAttribute("role");
    expect(screen.getByRole("listbox")).toBe(dialogRef.current);
    expect(dialogRef.current).toHaveClass("z-50");
    expect(dialogRef.current).toHaveAttribute("id", "picker-listbox");
  });
});
