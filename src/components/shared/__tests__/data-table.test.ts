import { estimateHeaderWidth } from "../data-table-utils";

describe("estimateHeaderWidth", () => {
  it("sizes the whole label on one line, with the sort pill's room", () => {
    // The sort pill truncates its label: 15 characters * 7 + 50.
    expect(estimateHeaderWidth("Collection Year")).toBe(155);
    expect(estimateHeaderWidth("Collection")).toBe(120);
  });

  it("clamps to [60, 250]", () => {
    expect(estimateHeaderWidth("A")).toBe(60);
    expect(estimateHeaderWidth("x".repeat(100))).toBe(250);
  });
});
