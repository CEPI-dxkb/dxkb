vi.mock("@/types/services", () => ({}));

import {
  sanitizeSampleId,
  getDefaultSampleIdFromPath,
  getDefaultSampleIdFromSrr,
  resolveSampleIdAndDate,
  transformSarsCov2WastewaterParams,
} from "../sars-cov2-wastewater-analysis-form-utils";

describe("sanitizeSampleId", () => {
  it.each([
    { name: "replaces dashes with underscores", input: "sample-id", expected: "sample_id" },
    { name: "replaces colons with underscores", input: "sample:id", expected: "sample_id" },
    { name: "replaces at-signs with underscores", input: "user@host", expected: "user_host" },
    { name: "replaces double quotes with underscores", input: 'sample"id', expected: "sample_id" },
    { name: "replaces single quotes with underscores", input: "sample'id", expected: "sample_id" },
    { name: "replaces semicolons with underscores", input: "sample;id", expected: "sample_id" },
    { name: "replaces brackets with underscores", input: "sample[id]", expected: "sample_id_" },
    { name: "replaces braces with underscores", input: "sample{id}", expected: "sample_id_" },
    { name: "replaces pipes with underscores", input: "sample|id", expected: "sample_id" },
    { name: "replaces backticks with underscores", input: "sample`id", expected: "sample_id" },
    { name: "replaces multiple invalid chars at once", input: "a-b:c@d", expected: "a_b_c_d" },
    {
      name: "returns value unchanged when no invalid chars are present",
      input: "valid_sample_123",
      expected: "valid_sample_123",
    },
  ])("$name", ({ input, expected }) => {
    expect(sanitizeSampleId(input)).toBe(expected);
  });
});

describe("getDefaultSampleIdFromPath", () => {
  it("extracts filename base from a full path", () => {
    expect(getDefaultSampleIdFromPath("/workspace/user/reads.fastq")).toBe(
      "reads",
    );
  });

  it("sanitizes invalid chars in the extracted filename base", () => {
    expect(getDefaultSampleIdFromPath("/ws/my-sample.fq")).toBe("my_sample");
  });

  it("handles path with no extension", () => {
    expect(getDefaultSampleIdFromPath("/ws/samplefile")).toBe("samplefile");
  });
});

describe("getDefaultSampleIdFromSrr", () => {
  it("strips dot-suffix from accession", () => {
    expect(getDefaultSampleIdFromSrr("SRR1234567.1")).toBe("SRR1234567");
  });

  it("returns accession as-is when no dot-suffix", () => {
    expect(getDefaultSampleIdFromSrr("SRR1234567")).toBe("SRR1234567");
  });
});

describe("resolveSampleIdAndDate", () => {
  it("sanitizes and returns the provided sample id", () => {
    const result = resolveSampleIdAndDate("my-sample", "");
    expect(result.sampleId).toBe("my_sample");
  });

  it("falls back to path when sample id is empty", () => {
    const result = resolveSampleIdAndDate("", "", "/ws/reads.fq");
    expect(result.sampleId).toBe("reads");
  });

  it("returns empty sampleId when no id and no fallback path", () => {
    const result = resolveSampleIdAndDate("", "");
    expect(result.sampleId).toBe("");
  });

  it("includes sampleLevelDate when provided and non-empty", () => {
    const result = resolveSampleIdAndDate("sample", "2024-01-15");
    expect(result.sampleLevelDate).toBe("2024-01-15");
  });

  it("trims sampleLevelDate", () => {
    const result = resolveSampleIdAndDate("sample", " 2024-01-15 ");
    expect(result).toEqual({ sampleId: "sample", sampleLevelDate: "2024-01-15" });
  });

  it("omits the sampleLevelDate key when date is whitespace-only", () => {
    const result = resolveSampleIdAndDate("sample", "   ");
    expect(result).toEqual({ sampleId: "sample" });
    expect(result).not.toHaveProperty("sampleLevelDate");
  });
});

describe("transformSarsCov2WastewaterParams", () => {
  const baseData = {
    recipe: "ARTIC" as const,
    primers: "ARTIC" as const,
    primer_version: "v4.1" as const,
    output_path: "/workspace/user/home",
    output_file: "wastewater-test",
    paired_end_libs: [],
    single_end_libs: [],
    srr_libs: [],
  };

  it("includes basic fields in the output", () => {
    const result = transformSarsCov2WastewaterParams(baseData as never);

    expect(result).toEqual(
      expect.objectContaining({
        recipe: "ARTIC",
        primers: "ARTIC",
        primer_version: "v4.1",
        output_path: "/workspace/user/home",
        output_file: "wastewater-test",
      }),
    );
  });

  it("does not include empty arrays for libraries", () => {
    const result = transformSarsCov2WastewaterParams(baseData as never);

    expect(result).not.toHaveProperty("paired_end_libs");
    expect(result).not.toHaveProperty("single_end_libs");
    expect(result).not.toHaveProperty("srr_libs");
  });

  it("maps paired_end_libs with sample_id and primers", () => {
    const data = {
      ...baseData,
      paired_end_libs: [
        {
          read1: "/ws/r1.fq",
          read2: "/ws/r2.fq",
          sample_id: "sample1",
          sample_level_date: "2024-01-15",
        },
      ],
    };

    const result = transformSarsCov2WastewaterParams(data as never);

    expect(result.paired_end_libs).toEqual([
      {
        read1: "/ws/r1.fq",
        read2: "/ws/r2.fq",
        sample_id: "sample1",
        primers: "ARTIC",
        primer_version: "v4.1",
        sample_level_date: "2024-01-15",
      },
    ]);
  });

  it("maps single_end_libs with sample_id and primers", () => {
    const data = {
      ...baseData,
      single_end_libs: [
        {
          read: "/ws/reads.fq",
          sample_id: "single1",
          sample_level_date: "",
        },
      ],
    };

    const result = transformSarsCov2WastewaterParams(data as never);

    expect(result.single_end_libs).toEqual([
      {
        read: "/ws/reads.fq",
        sample_id: "single1",
        primers: "ARTIC",
        primer_version: "v4.1",
      },
    ]);
  });

  it("maps srr_libs with sample_id, primers, and optional title", () => {
    const data = {
      ...baseData,
      srr_libs: [
        {
          srr_accession: "SRR123456",
          sample_id: "srr1",
          sample_level_date: "2024-06-01",
          title: "My SRA Run",
        },
      ],
    };

    const result = transformSarsCov2WastewaterParams(data as never);

    expect(result.srr_libs).toEqual([
      {
        srr_accession: "SRR123456",
        sample_id: "srr1",
        primers: "ARTIC",
        primer_version: "v4.1",
        sample_level_date: "2024-06-01",
        title: "My SRA Run",
      },
    ]);
  });

  it("omits sample_level_date from libs when empty", () => {
    const data = {
      ...baseData,
      paired_end_libs: [
        {
          read1: "/ws/r1.fq",
          read2: "/ws/r2.fq",
          sample_id: "s1",
          sample_level_date: "",
        },
      ],
    };

    const result = transformSarsCov2WastewaterParams(data as never);
    const lib = (result.paired_end_libs as Record<string, unknown>[])[0];

    expect(lib).not.toHaveProperty("sample_level_date");
  });

  it("omits title from srr_libs when not present", () => {
    const data = {
      ...baseData,
      srr_libs: [
        {
          srr_accession: "SRR999",
          sample_id: "s1",
          sample_level_date: "",
        },
      ],
    };

    const result = transformSarsCov2WastewaterParams(data as never);
    const lib = (result.srr_libs as Record<string, unknown>[])[0];

    expect(lib).not.toHaveProperty("title");
    expect(lib).not.toHaveProperty("sample_level_date");
  });
});
