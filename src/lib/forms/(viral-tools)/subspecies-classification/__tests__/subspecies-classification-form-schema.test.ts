import {
  subspeciesClassificationFormSchema,
  defaultSubspeciesClassificationFormValues,
} from "../subspecies-classification-form-schema";

const validPayload = {
  ...defaultSubspeciesClassificationFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "ssc-1",
  input_fasta_data: ">seq\nACGTACGTACGT\n",
};

describe("subspeciesClassificationFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = subspeciesClassificationFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires a sequence for the fasta_data input source", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_data",
      input_fasta_data: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_fasta_data"],
        message: "Sequence is required when entering sequence",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects empty output_file", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      output_file: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects malformed FASTA data", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      input_fasta_data: ">seq\n1234",
    });
    expect(result.success).toBe(false);
  });
  it("requires a workspace FASTA path for the fasta_file input source", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_file",
      input_fasta_file: "  ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_fasta_file"],
        message: "FASTA file is required when selecting a file",
      }),
    ]);
  });

  it("accepts a chosen FASTA file without pasted data", () => {
    const result = subspeciesClassificationFormSchema.safeParse({
      ...validPayload,
      input_source: "fasta_file",
      input_fasta_data: "",
      input_fasta_file: "/ws/seq.fa",
    });
    expect(result.success).toBe(true);
  });
});
