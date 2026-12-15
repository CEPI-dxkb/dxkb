import {
  genomeAssemblyFormSchema,
  defaultGenomeAssemblyFormValues,
} from "../genome-assembly-form-schema";

const validPayload = {
  ...defaultGenomeAssemblyFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "assembly-1",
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

describe("genomeAssemblyFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = genomeAssemblyFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a form with no libraries of any kind", () => {
    const result = genomeAssemblyFormSchema.safeParse({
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

  it("safeParse rejects empty output_file", () => {
    const result = genomeAssemblyFormSchema.safeParse({
      ...validPayload,
      output_file: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects empty recipe (required string)", () => {
    const result = genomeAssemblyFormSchema.safeParse({
      ...validPayload,
      recipe: "",
    });
    expect(result.success).toBe(false);
  });
  it("refuses Canu without a positive genome size, on genome_size", () => {
    for (const genomeSize of [undefined, 0]) {
      const result = genomeAssemblyFormSchema.safeParse({
        ...validPayload,
        recipe: "canu",
        genome_size: genomeSize,
      });
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ["genome_size"],
          message: "Genome size is required when using Canu assembly strategy",
        }),
      ]);
    }
  });

  it("accepts Canu with a genome size, and other recipes without one", () => {
    expect(
      genomeAssemblyFormSchema.safeParse({
        ...validPayload,
        recipe: "canu",
        genome_size: 4_600_000,
      }).success,
    ).toBe(true);
    expect(
      genomeAssemblyFormSchema.safeParse({
        ...validPayload,
        recipe: "unicycler",
        genome_size: undefined,
      }).success,
    ).toBe(true);
  });
});
