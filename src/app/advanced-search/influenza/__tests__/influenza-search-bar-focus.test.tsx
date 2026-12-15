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

    fireEvent.pointerDown(strain);
    act(() => {
      strain.focus();
    });

    expect(scrollBy).not.toHaveBeenCalled();
  });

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
