import {
  genomeAlignmentFormSchema,
  defaultGenomeAlignmentFormValues,
} from "../genome-alignment-form-schema";

const validPayload = {
  ...defaultGenomeAlignmentFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "ga-1",
  genome_ids: ["83332.111", "83333.111"],
};

describe("genomeAlignmentFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = genomeAlignmentFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a single genome with the at-least-two message", () => {
    const result = genomeAlignmentFormSchema.safeParse({
      ...validPayload,
      genome_ids: ["83332.111"],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["genome_ids"],
        message: "Select at least two genomes",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = genomeAlignmentFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });
});
