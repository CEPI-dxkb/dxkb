import { fromLocalDateParam, toLocalDateParam } from "../local-date";

describe("local date params", () => {
  it("writes the local calendar day, zero-padded", () => {
    expect(toLocalDateParam(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("reads a day back as local midnight", () => {
    const day = fromLocalDateParam("2026-09-10");
    expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 8, 10, 0]);
  });

  it("round-trips a day", () => {
    expect(toLocalDateParam(fromLocalDateParam("2024-02-29"))).toBe("2024-02-29");
  });
});
