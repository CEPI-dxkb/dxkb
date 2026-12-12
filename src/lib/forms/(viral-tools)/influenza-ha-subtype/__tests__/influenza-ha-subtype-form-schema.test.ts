import {
  influenzaHaSubtypeFormSchema,
  defaultInfluenzaHaSubtypeFormValues,
} from "../influenza-ha-subtype-form-schema";

const validPayload = {
  ...defaultInfluenzaHaSubtypeFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "ha-1",
  input_fasta_data: ">seq\nMKAILVVLL\n",
  types: ["H1N1pdm"],
};

describe("influenzaHaSubtypeFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires pasted FASTA data for the fasta_data input source", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_data",
      input_fasta_data: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_fasta_data"],
        message: "Enter at least one protein sequence in FASTA format",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects mixed protein and nucleotide records", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      input_fasta_data: ">protein\nMKAILVVLL\n>dna\nACGTACGT",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an empty types array", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      types: [],
    });
    expect(result.success).toBe(false);
  });
  it("requires a workspace path for the fasta_file input source", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_file",
      input_fasta_file: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_fasta_file"],
        message: "Select a FASTA file from your workspace",
      }),
    ]);
  });

  it("requires a workspace path for the feature_group input source", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      input_source: "feature_group",
      input_feature_group: "",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_feature_group"],
        message: "Select a feature group from your workspace",
      }),
    ]);
  });

  it("accepts a chosen FASTA file without pasted data", () => {
    const result = influenzaHaSubtypeFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_file",
      input_fasta_data: "",
      input_fasta_file: "/ws/ha.fa",
    });
    expect(result.success).toBe(true);
  });
});
