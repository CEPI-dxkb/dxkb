import {
  proteomeComparisonFormSchema,
  defaultProteomeComparisonFormValues,
} from "../proteome-comparison-form-schema";

const validPayload = {
  ...defaultProteomeComparisonFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "pc-1",
  ref_genome_id: "511145.12",
  comparison_items: [
    {
      id: "id-1",
      name: "Mycobacterium tuberculosis",
      genome_id: "83332.111",
      type: "genome" as const,
    },
  ],
};

describe("proteomeComparisonFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = proteomeComparisonFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires a reference genome for the genome source type", () => {
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      ref_source_type: "genome",
      ref_genome_id: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["ref_genome_id"],
        message: "Please select a reference genome",
      }),
    ]);
  });

  it("requires at least one comparison genome", () => {
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      comparison_items: [],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["comparison_items"],
        message: "At least 1 comparison genome must be added",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects ref_source_type=fasta with empty ref_fasta_file", () => {
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      ref_source_type: "fasta",
      ref_fasta_file: "",
      ref_genome_id: undefined,
    });
    expect(result.success).toBe(false);
  });

  it("counts each genome of a genome group against the limit", () => {
    const group = (genomeCount: number) => ({
      id: "group-1",
      name: "Group",
      path: "/e2e-test-user@patricbrc.org/home/Genome Groups/Group",
      type: "genome_group" as const,
      genome_ids: Array.from(
        { length: genomeCount },
        (_, i) => `${String(i)}.1`,
      ),
    });

    // A genome group counts each of its genomes, so nine is the limit although the list holds two rows.
    expect(
      proteomeComparisonFormSchema.safeParse({
        ...validPayload,
        comparison_items: [...validPayload.comparison_items, group(8)],
      }).success,
    ).toBe(true);
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      comparison_items: [...validPayload.comparison_items, group(9)],
    });
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ["comparison_items"],
        message: "Maximum 9 comparison genomes allowed",
      }),
    );
  });
  it("requires a feature group when the reference is a feature group", () => {
    const result = proteomeComparisonFormSchema.safeParse({
      ...validPayload,
      ref_source_type: "feature_group",
      ref_feature_group: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["ref_feature_group"],
        message: "Please select a feature group",
      }),
    ]);
  });

  it.each(["abc", "1e", "-1", "1.e-5", "1e-5x"])(
    "rejects the malformed E-value %s",
    (value) => {
      const result = proteomeComparisonFormSchema.safeParse({
        ...validPayload,
        max_e_val: value,
      });
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ["max_e_val"],
          message: "Invalid E-value format (e.g., 1e-5, 0.001)",
        }),
      ]);
    },
  );

  it.each(["1e-5", "0.001", "10", "1E-10"])("accepts the E-value %s", (value) => {
    expect(
      proteomeComparisonFormSchema.safeParse({
        ...validPayload,
        max_e_val: value,
      }).success,
    ).toBe(true);
  });
});
