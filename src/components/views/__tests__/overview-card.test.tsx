import { render, screen } from "@testing-library/react";
import { OverviewField } from "../overview-card";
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

