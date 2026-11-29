vi.mock("./subspecies-classification-form-schema", () => ({}));

import {
  transformSubspeciesClassificationParams,
} from "../subspecies-classification-form-utils";

describe("transformSubspeciesClassificationParams", () => {
  const baseData = {
    input_source: "fasta_data" as const,
    virus_type: "SARS-CoV-2",
    input_fasta_data: ">seq1\nATCGATCG",
    input_fasta_file: "",
    output_path: "/workspace/user/home",
    output_file: "subspecies-test",
  };

  it("includes basic fields in the output", () => {
    const result = transformSubspeciesClassificationParams(
      baseData,
    );

    expect(result).toEqual(
      expect.objectContaining({
        input_source: "fasta_data",
        virus_type: "SARS-CoV-2",
        output_path: "/workspace/user/home",
        output_file: "subspecies-test",
      }),
    );
  });

  it("trims input_fasta_data", () => {
    const data = {
      ...baseData,
      input_fasta_data: "  >seq1\nATCG  ",
    };

    const result = transformSubspeciesClassificationParams(data);

    expect(result.input_fasta_data).toBe(">seq1\nATCG");
  });

  it("includes input_fasta_file when input_source is fasta_file", () => {
    const data = {
      ...baseData,
      input_source: "fasta_file" as const,
      input_fasta_file: "/ws/sequences.fa",
    };

    const result = transformSubspeciesClassificationParams(data);

    expect(result.input_fasta_file).toBe("/ws/sequences.fa");
    expect(result).not.toHaveProperty("input_fasta_data");
  });

  it("trims input_fasta_file path", () => {
    const data = {
      ...baseData,
      input_source: "fasta_file" as const,
      input_fasta_file: "  /ws/sequences.fa  ",
    };

    const result = transformSubspeciesClassificationParams(data);

    expect(result.input_fasta_file).toBe("/ws/sequences.fa");
  });

  it("does not include fasta_file key when input_source is fasta_data", () => {
    const result = transformSubspeciesClassificationParams(
      baseData,
    );

    expect(result).not.toHaveProperty("input_fasta_file");
  });

  it("trims virus_type, output_path, and output_file", () => {
    const data = {
      ...baseData,
      virus_type: "  SARS-CoV-2  ",
      output_path: "  /workspace/user  ",
      output_file: "  test  ",
    };

    const result = transformSubspeciesClassificationParams(data);

    expect(result.virus_type).toBe("SARS-CoV-2");
    expect(result.output_path).toBe("/workspace/user");
    expect(result.output_file).toBe("test");
  });
});
