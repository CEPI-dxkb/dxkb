import {
  taxonomicClassificationFormSchema,
  defaultTaxonomicClassificationFormValues,
} from "../taxonomic-classification-form-schema";

const validPayload = {
  ...defaultTaxonomicClassificationFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "tax-1",
  paired_end_libs: [
    {
      _id: "lib-1",
      _type: "paired" as const,
      read1: "/ws/r1.fq",
      read2: "/ws/r2.fq",
      platform: "illumina",
      sample_id: "sample-1",
    },
  ],
  paired_sample_id: "sample-1",
};

describe("taxonomicClassificationFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = taxonomicClassificationFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a form with no libraries of any kind", () => {
    const result = taxonomicClassificationFormSchema.safeParse({
      ...validPayload,
      paired_end_libs: [],
      single_end_libs: [],
      srr_libs: [],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["paired_end_libs"],
        message:
          "At least one library (paired, single, or SRA) must be provided",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = taxonomicClassificationFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });
  describe("sequence type cross checks", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = taxonomicClassificationFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    it("accepts a 16S job with the Default analysis and a 16S database", () => {
      expect(
        issues({
          sequence_type: "16s",
          analysis_type: "default",
          database: "SILVA",
        }),
      ).toEqual([]);
    });

    it("rejects a 16S job with a non-default analysis type", () => {
      expect(
        issues({
          sequence_type: "16s",
          analysis_type: "microbiome",
          database: "SILVA",
        }),
      ).toEqual([
        {
          path: ["analysis_type"],
          message: "16S sequencing only supports Default analysis type",
        },
      ]);
    });

    it("rejects a WGS job with the Default analysis type", () => {
      expect(
        issues({
          sequence_type: "wgs",
          analysis_type: "default",
          database: "bvbrc",
        }),
      ).toEqual([
        {
          path: ["analysis_type"],
          message: "WGS sequencing does not support Default analysis type",
        },
      ]);
    });

    it("rejects a WGS job with a 16S database", () => {
      expect(
        issues({
          sequence_type: "wgs",
          analysis_type: "microbiome",
          database: "SILVA",
        }),
      ).toEqual([
        {
          path: ["database"],
          message: "WGS sequencing requires BV-BRC or Kraken2 Standard database",
        },
      ]);
    });

    it("rejects a 16S job with the Kraken2 standard database", () => {
      expect(
        issues({
          sequence_type: "16s",
          analysis_type: "default",
          database: "standard",
        }),
      ).toEqual([
        {
          path: ["database"],
          message: "16S sequencing requires SILVA or Greengenes database",
        },
      ]);
    });
  });
});
