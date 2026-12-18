import {
  fieldNumberFormat,
  formatCountOf,
  formatEvalue,
  formatGcContent,
  formatInteger,
  formatNumber,
} from "../number-format";

describe("formatInteger", () => {
  it.each([
    [25405, "25,405"],
    [9471553, "9,471,553"],
    [999, "999"],
    [0, "0"],
    ["2841", "2,841"],
  ])("writes %j as %s", (value, expected) => {
    expect(formatInteger(value)).toBe(expected);
  });

  it.each([
    [12.5, "12.5"],
    ["n/a", "n/a"],
    ["", ""],
  ])("leaves %j as is", (value, expected) => {
    expect(formatInteger(value)).toBe(expected);
  });
});

describe("formatCountOf", () => {
  it.each([
    [1, "1 value"],
    [0, "0 values"],
    [2, "2 values"],
    [10_000, "10,000 values"],
  ])("writes %j as %s", (count, expected) => {
    expect(formatCountOf(count, "value", "values")).toBe(expected);
  });
});

describe("formatGcContent", () => {
  it.each([
    [43.078133, "43.08"],
    [50, "50.00"],
    ["38.5", "38.50"],
  ])("writes %j as %s", (value, expected) => {
    expect(formatGcContent(value)).toBe(expected);
  });

  it("leaves an unreadable value as is", () => {
    expect(formatGcContent("unknown")).toBe("unknown");
  });
});

describe("formatEvalue", () => {
  it.each([
    ["4.79974E-25", "4.80e-25"],
    ["1E-20", "1.00e-20"],
    [0.000123456, "1.23e-4"],
    [2, "2.00e+0"],
    [0, "0"],
  ])("writes %j as %s", (value, expected) => {
    expect(formatEvalue(value)).toBe(expected);
  });

  it("keeps InterPro's '-' placeholder", () => {
    expect(formatEvalue("-")).toBe("-");
  });
});

describe("formatNumber", () => {
  it("dispatches on the format", () => {
    expect(formatNumber("integer", 25405)).toBe("25,405");
    expect(formatNumber("gcContent", 43.078133)).toBe("43.08");
    expect(formatNumber("evalue", "4.79974E-25")).toBe("4.80e-25");
  });
});

describe("fieldNumberFormat", () => {
  it.each([
    ["genome_length", "integer"],
    ["contigs", "integer"],
    ["start", "integer"],
    ["aa_length", "integer"],
    ["total_assays", "integer"],
    ["gc_content", "gcContent"],
    ["e_value", "evalue"],
  ])("formats %s as %s", (field, format) => {
    expect(fieldNumberFormat(field)).toBe(format);
  });

  it.each([
    "taxon_id",
    "genome_id",
    "collection_year",
    "host_age",
    "collection_latitude",
    "resolution",
    "classifier_score",
    "genetic_code",
  ])("leaves %s as stored", (field) => {
    expect(fieldNumberFormat(field)).toBeUndefined();
  });
});
