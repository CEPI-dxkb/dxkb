import {
  entireExportCellBudget,
  entireExportDisabledReason,
} from "../export-limit";

describe("entireExportDisabledReason", () => {
  it("allows an alignment of exactly the cell budget", () => {
    expect(entireExportCellBudget).toBe(250_000);
    expect(entireExportDisabledReason(500, 500)).toBeNull();
    expect(entireExportDisabledReason(1, 250_000)).toBeNull();
  });

  it("refuses one cell more than the budget, naming the size and the way out", () => {
    expect(entireExportDisabledReason(250_001, 1)).toBe(
      "Too large to export as one SVG (250,001 cells). Export the current view instead.",
    );
  });

  it("counts rows times columns", () => {
    expect(entireExportDisabledReason(300, 2000)).toBe(
      "Too large to export as one SVG (600,000 cells). Export the current view instead.",
    );
  });

  it("allows a small alignment", () => {
    expect(entireExportDisabledReason(2, 4)).toBeNull();
  });
});
