import { render, screen } from "@testing-library/react";
import { OverviewCard, OverviewField } from "../overview-card";
import {
  formatOverviewValue,
  isOverviewValueAvailable,
} from "../overview-value-policy";

describe("isOverviewValueAvailable", () => {
  it("treats null and undefined as unavailable", () => {
    expect(isOverviewValueAvailable(null)).toBe(false);
    expect(isOverviewValueAvailable(undefined)).toBe(false);
  });

  it("treats an empty string as unavailable", () => {
    expect(isOverviewValueAvailable("")).toBe(false);
  });

  it("treats an empty array or an array of blank strings as unavailable", () => {
    expect(isOverviewValueAvailable([])).toBe(false);
    expect(isOverviewValueAvailable(["", "   "])).toBe(false);
  });

  it("treats a populated non-primitive object as available", () => {
    expect(isOverviewValueAvailable({ a: 1 })).toBe(true);
  });

  it("treats an empty object ({}) as unavailable (no content to serialize)", () => {
    expect(isOverviewValueAvailable({})).toBe(false);
  });

  it("treats a value that JSON-serializes to no content as unavailable", () => {
    // JSON.stringify of a function returns undefined; it must fall through to
    // unavailable.
    expect(isOverviewValueAvailable(() => undefined)).toBe(false);
  });

  it("treats 0 as available", () => {
    expect(isOverviewValueAvailable(0)).toBe(true);
  });
});

describe("formatOverviewValue", () => {
  it("formats null as Not available", () => {
    expect(formatOverviewValue(null)).toBe("Not available");
  });

  it("formats a populated non-primitive object as real JSON (never [object Object])", () => {
    expect(formatOverviewValue({ a: 1, b: "two" })).toBe('{"a":1,"b":"two"}');
  });

  it("formats 0 as '0'", () => {
    expect(formatOverviewValue(0)).toBe("0");
  });

  it("formats a scalar array joined by comma-space without blank entries", () => {
    expect(formatOverviewValue(["a", "", "  ", "b", "c"])).toBe("a, b, c");
  });

  it("formats a mixed array by dropping non-primitive items", () => {
    expect(formatOverviewValue(["a", { drop: true }, "c"])).toBe("a, c");
  });

  it("formats a plain string unchanged", () => {
    expect(formatOverviewValue("hello")).toBe("hello");
  });
});

describe("OverviewField", () => {
  it("renders a populated non-primitive object as real JSON instead of [object Object]", () => {
    render(<OverviewField label="Metadata" value={{ nested: true }} />);
    expect(screen.getByText("Metadata")).toBeInTheDocument();
    expect(screen.getByText('{"nested":true}')).toBeInTheDocument();
  });
});

describe("OverviewCard", () => {
  function renderCard() {
    const { container } = render(
      <OverviewCard title="Assembly summary">
        <p>body</p>
      </OverviewCard>,
    );
    return {
      card: container.querySelector('[data-slot="card"]'),
      header: container.querySelector('[data-slot="card-header"]'),
      content: container.querySelector('[data-slot="card-content"]'),
    };
  }

  it("pads and spaces itself at 12px, as the compact panel cards do", () => {
    const { card, header, content } = renderCard();
    expect(card).toHaveClass("gap-3", "py-3");
    expect(header).toHaveClass("px-3");
    expect(content).toHaveClass("px-3");
  });

  it("drops the 16px defaults the 12px classes replace", () => {
    const { card, header, content } = renderCard();
    // One class per call: a multi-class `not.toHaveClass` passes unless every class is present.
    expect(card).not.toHaveClass("gap-4");
    expect(card).not.toHaveClass("py-4");
    expect(header).not.toHaveClass("px-4");
    expect(content).not.toHaveClass("px-4");
  });

  // `data-size="sm"` is what shrinks the title (CardTitle's `text-sm` is a
  // `group-data-[size=sm]/card:` variant), so the attribute is the check: a
  // `text-base` class assertion would pass in both sizes.
  it("keeps the default card size so the title is not the 14px compact title", () => {
    const { card } = renderCard();
    expect(card).toHaveAttribute("data-size", "default");
    expect(card).not.toHaveAttribute("data-size", "sm");
  });
});
