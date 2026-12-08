import {
  msaSnpAnalysisFormSchema,
  defaultMsaSnpAnalysisFormValues,
} from "../msa-snp-analysis-form-schema";

const validPayload = {
  ...defaultMsaSnpAnalysisFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "msa-1",
  feature_groups: "/ws/group",
};

describe("msaSnpAnalysisFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = msaSnpAnalysisFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires a feature group for the feature group input type", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      input_status: "unaligned",
      input_type: "input_feature_group",
      feature_groups: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["feature_groups"],
        message: "Feature group is required",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid aligner enum", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      aligner: "not-an-aligner",
    });
    expect(result.success).toBe(false);
  });
});
