import { act, fireEvent, screen } from "@testing-library/react";
import type { MockInstance } from "vitest";

import { distinctOptions, renderForm } from "./form-test-utils";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: () => distinctOptions(),
}));

// jsdom has no layout: every element is stubbed where the page would measure it. The bar's top
// is at 742 (a 1280x800 viewport), and a field at 766-798 is fully under it.
const barTop = 742;
const underBar = { top: 766, bottom: 798 };

function stubRect(element: Element, { top, bottom }: { top: number; bottom: number }) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ x: 0, y: top, width: 200, height: bottom - top }),
  );
}

/** The pinned Reset/Search bar: the sticky wrapper around the service forms' controls row. */
function stubBar() {
  const row = screen.getByRole("button", { name: "Reset" }).closest(".service-form-controls");
  const bar = row?.parentElement;
  if (!bar) throw new Error("The Reset/Search bar was not found.");
  stubRect(bar, { top: barTop, bottom: barTop + 58 });
}

describe("InfluenzaSearch keeps keyboard focus clear of the pinned Reset/Search bar", () => {
  let scrollBy: MockInstance<(x: number, y: number) => void>;

  beforeEach(() => {
    scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("scrolls a field that keyboard focus reaches under the bar up above it", () => {
    renderForm();
    stubBar();
    const strain = screen.getByLabelText("Strain Name");
    stubRect(strain, underBar);

    act(() => {
      strain.focus();
    });

    // 22px of room above the bar: 798 - (742 - 22).
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 78);
  });

  it("leaves the page still when the focus came from a press, so the click lands where it began", () => {
    renderForm();
    stubBar();
    const strain = screen.getByLabelText("Strain Name");
    stubRect(strain, underBar);

    fireEvent.pointerDown(strain, { pointerType: "mouse" });
    act(() => {
      strain.focus();
    });

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it.each([
    ["released over the form", () => screen.getByText("Search Type"), "pointerUp"],
    ["released outside the form", () => document.body, "pointerUp"],
    ["cancelled by the browser", () => document.body, "pointerCancel"],
  ] as const)(
    "scrolls a field that keyboard focus reaches later, after a mouse press on something that takes no focus %s",
    (_name, endTarget, endEvent) => {
      renderForm();
      stubBar();
      const strain = screen.getByLabelText("Strain Name");
      stubRect(strain, underBar);

      // A press on card text moves no focus, so no focus event clears the pointer flag.
      fireEvent.pointerDown(screen.getByText("Search Type"), { pointerType: "mouse" });
      fireEvent[endEvent](endTarget(), { pointerType: "mouse" });
      expect(document.body).toHaveFocus();
      act(() => {
        strain.focus();
      });

      expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 78);
    },
  );

  it("still clears the flag when a descendant stops the pointerup from bubbling", () => {
    renderForm();
    stubBar();
    const strain = screen.getByLabelText("Strain Name");
    stubRect(strain, underBar);
    const text = screen.getByText("Search Type");
    text.addEventListener("pointerup", (event) => {
      event.stopPropagation();
    });

    fireEvent.pointerDown(text, { pointerType: "mouse" });
    fireEvent.pointerUp(text, { pointerType: "mouse" });
    act(() => {
      strain.focus();
    });

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 78);
  });

  it("keeps the page still for the focus a mouse press starts, and the pointerup after it changes nothing", () => {
    renderForm();
    stubBar();
    const strain = screen.getByLabelText("Strain Name");
    stubRect(strain, underBar);

    // The focus a mouse press starts comes with its pointerdown, ahead of the pointerup.
    fireEvent.pointerDown(strain, { pointerType: "mouse" });
    act(() => {
      strain.focus();
    });
    fireEvent.pointerUp(strain, { pointerType: "mouse" });

    expect(scrollBy).not.toHaveBeenCalled();
  });

  // A touch or pen tap runs pointerdown, pointerup, and only then the compatibility mousedown
  // that focuses: a scroll there would move the page under the finger before the click.
  it.each(["touch", "pen"])("leaves the page still for the focus a %s tap starts after its pointerup", (pointerType) => {
    renderForm();
    stubBar();
    const strain = screen.getByLabelText("Strain Name");
    stubRect(strain, underBar);

    fireEvent.pointerDown(strain, { pointerType });
    fireEvent.pointerUp(strain, { pointerType });
    act(() => {
      strain.focus();
    });
    fireEvent.click(strain);

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it.each([
    [
      "click",
      (target: Element) => {
        fireEvent.pointerUp(target, { pointerType: "touch" });
        fireEvent.click(target);
      },
    ],
    [
      "pointercancel",
      (target: Element) => {
        fireEvent.pointerCancel(target, { pointerType: "touch" });
      },
    ],
  ] as const)(
    "scrolls a field that keyboard focus reaches later, after a touch press on something that takes no focus ends with a %s",
    (_name, end) => {
      renderForm();
      stubBar();
      const strain = screen.getByLabelText("Strain Name");
      stubRect(strain, underBar);
      const text = screen.getByText("Search Type");

      fireEvent.pointerDown(text, { pointerType: "touch" });
      end(text);
      act(() => {
        strain.focus();
      });

      expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 78);
    },
  );

  it("ignores focus inside a popup portaled outside the form, though React bubbles it through the form", async () => {
    const user = renderForm();
    await user.click(screen.getByRole("button", { name: "Advanced options" }));
    await user.click(screen.getByRole("combobox", { name: "Row 1 field" }));
    const [, option] = await screen.findAllByRole("option");
    const form = document.querySelector("form");
    expect(form?.contains(option)).toBe(false);
    stubBar();
    stubRect(option, underBar);
    scrollBy.mockClear();

    act(() => {
      option.focus();
    });

    expect(option).toHaveFocus();
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
