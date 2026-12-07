import {
  variationAnalysisFormSchema,
  defaultVariationAnalysisFormValues,
} from "../variation-analysis-form-schema";

const validPayload = {
  ...defaultVariationAnalysisFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "var-1",
  reference_genome_id: "511145.12",
  paired_end_libs: [
    {
      _id: "lib-1",
      _type: "paired" as const,
      read1: "/ws/r1.fq",
      read2: "/ws/r2.fq",
      platform: "illumina",
    },
  ],
};

describe("variationAnalysisFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = variationAnalysisFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a form with no libraries of any kind", () => {
    const result = variationAnalysisFormSchema.safeParse({
      ...validPayload,
      paired_end_libs: [],
      single_end_libs: [],
      srr_ids: [],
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
    const result = variationAnalysisFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });
});
