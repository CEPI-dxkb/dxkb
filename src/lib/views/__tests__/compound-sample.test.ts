import { formatIsoDatePrefix, resolveCompoundSample } from "../compound-sample";

interface TestRecord {
  sample_identifier: string;
}

function parseTestRecord(row: Record<string, unknown>): TestRecord {
  if (
    typeof row.sample_identifier !== "string" ||
    typeof row.pathogen_test_type !== "string"
  ) {
    throw new Error(`Invalid compound-sample row: ${JSON.stringify(row)}`);
  }
  return { sample_identifier: row.sample_identifier };
}

describe("resolveCompoundSample", () => {
  it("derives ambiguity choices from facets even when the returned rows are invalid", async () => {
    const collection = vi.fn().mockResolvedValue({
      // These rows must never be parsed: neither satisfies parseTestRecord.
      rows: [{ id: "1", sample_identifier: "sample" }],
      total: 3,
      facets: {
        pathogen_test_type: [
          { value: "PCR", count: 1 },
          { value: "culture", count: 1 },
          { value: "RAT/antigen", count: 2 },
        ],
      },
      page: 1,
      pageSize: 2,
    });

    await expect(
      resolveCompoundSample(
        { collection },
        {
          resource: "surveillance",
          sampleIdentifier: "sample",
          discriminatorField: "pathogen_test_type",
          parseRecord: parseTestRecord,
        },
      ),
    ).resolves.toEqual({
      status: "ambiguous",
      discriminatorValues: ["PCR", "culture"],
    });
  });

  it("still schema-validates the single row for a unique result", async () => {
    const collection = vi.fn().mockResolvedValue({
      // The one row that will be displayed must still be rejected by
      // parseRecord.
      rows: [{ id: "1", sample_identifier: "sample" }],
      total: 1,
      facets: {},
      page: 1,
      pageSize: 2,
    });

    await expect(
      resolveCompoundSample(
        { collection },
        {
          resource: "surveillance",
          sampleIdentifier: "sample",
          discriminatorField: "pathogen_test_type",
          parseRecord: parseTestRecord,
        },
      ),
    ).rejects.toThrow("Invalid compound-sample row");
  });

  it("parses the row for a valid unique result", async () => {
    const collection = vi.fn().mockResolvedValue({
      rows: [
        { id: "1", sample_identifier: "sample", pathogen_test_type: "PCR" },
      ],
      total: 1,
      facets: {},
      page: 1,
      pageSize: 2,
    });

    await expect(
      resolveCompoundSample(
        { collection },
        {
          resource: "surveillance",
          sampleIdentifier: "sample",
          discriminatorField: "pathogen_test_type",
          parseRecord: parseTestRecord,
        },
      ),
    ).resolves.toEqual({
      status: "unique",
      record: { sample_identifier: "sample" },
    });
  });
});

describe("formatIsoDatePrefix", () => {
  it("keeps the year, month and day a value carries and drops the time", () => {
    expect(formatIsoDatePrefix("2024")).toBe("2024");
    expect(formatIsoDatePrefix("2024-06")).toBe("2024-06");
    expect(formatIsoDatePrefix("2024-06-15T14:30:00Z")).toBe("2024-06-15");
  });

  it("returns a value that is not an ISO date as it is, and null for none", () => {
    expect(formatIsoDatePrefix("spring 2024")).toBe("spring 2024");
    expect(formatIsoDatePrefix("")).toBeNull();
    expect(formatIsoDatePrefix(null)).toBeNull();
    expect(formatIsoDatePrefix(undefined)).toBeNull();
  });
});
