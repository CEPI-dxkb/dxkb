import {
  fastqUtilitiesFormSchema,
  defaultFastqUtilitiesFormValues,
} from "../fastq-utilities-form-schema";

const validPayload = {
  ...defaultFastqUtilitiesFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "fastq-1",
  recipe: ["trim" as const],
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

describe("fastqUtilitiesFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = fastqUtilitiesFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a form with no libraries of any kind", () => {
    const result = fastqUtilitiesFormSchema.safeParse({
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

  it("requires a target genome when the align action is selected", () => {
    const result = fastqUtilitiesFormSchema.safeParse({
      ...validPayload,
      recipe: ["align" as const],
      reference_genome_id: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["reference_genome_id"],
        message: "Target Genome is required when Align action is selected",
      }),
    ]);
  });

  it("safeParse rejects an empty recipe", () => {
    const result = fastqUtilitiesFormSchema.safeParse({
      ...validPayload,
      recipe: [],
    });
    expect(result.success).toBe(false);
  });
});
