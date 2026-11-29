import {
  hasCountyData,
  isStateViewAvailable,
} from "../county-availability";

describe("hasCountyData", () => {
  it("is false when every county count is zero", () => {
    expect(hasCountyData({ countyData: { "Illinois|Cook": 0 } })).toBe(false);
  });

  it("is true when any county has genomes, in any state", () => {
    expect(
      hasCountyData({ countyData: { "Illinois|Cook": 0, "Texas|Harris": 9 } }),
    ).toBe(true);
  });
});

describe("isStateViewAvailable", () => {
  it("is true when a county has genomes", () => {
    expect(isStateViewAvailable({ countyData: { "Texas|Harris": 9 } })).toBe(
      true,
    );
  });

  it("is false with neither county data nor a county error", () => {
    expect(isStateViewAvailable({ countyData: { "Illinois|Cook": 0 } })).toBe(
      false,
    );
  });

  it("is true when the county query failed, though it left no data", () => {
    expect(
      isStateViewAvailable({ countyData: {}, countyError: "county failed" }),
    ).toBe(true);
  });
});
