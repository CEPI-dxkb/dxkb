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
  it("rejects a repeated genome id", () => {
    const result = genomeAlignmentFormSchema.safeParse({
      ...validPayload,
      genome_ids: ["83332.111", "83333.111", "83332.111"],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["genome_ids"],
        message: "Duplicate genomes are not allowed",
      }),
    ]);
  });

  it("requires a seed weight once manual mode is on", () => {
    const result = genomeAlignmentFormSchema.safeParse({
      ...validPayload,
      manual_seed_weight: true,
      seed_weight: undefined,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["seed_weight"],
        message: "Seed weight is required when manual mode is enabled",
      }),
    ]);
  });

  it("lets the seed weight stay empty while manual mode is off", () => {
    const result = genomeAlignmentFormSchema.safeParse({
      ...validPayload,
      manual_seed_weight: false,
      seed_weight: undefined,
    });
    expect(result.success).toBe(true);
  });
});
