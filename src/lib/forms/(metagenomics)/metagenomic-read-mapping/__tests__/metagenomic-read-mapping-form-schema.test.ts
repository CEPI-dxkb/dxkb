import {
  metagenomicReadMappingFormSchema,
  defaultMetagenomicReadMappingFormValues,
} from "../metagenomic-read-mapping-form-schema";

const validPayload = {
  ...defaultMetagenomicReadMappingFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "mrm-1",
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

describe("metagenomicReadMappingFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = metagenomicReadMappingFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a form with no libraries of any kind", () => {
    const result = metagenomicReadMappingFormSchema.safeParse({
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
    const result = metagenomicReadMappingFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects gene_set_type=fasta_file with empty gene_set_fasta", () => {
    const result = metagenomicReadMappingFormSchema.safeParse({
      ...validPayload,
      gene_set_type: "fasta_file",
      gene_set_fasta: "",
    });
    expect(result.success).toBe(false);
    // Pin the issue to the FASTA-specific refinement so an unrelated rejection cannot pass.
    if (!result.success) {
      const fastaIssue = result.error.issues.find((issue) =>
        issue.path.includes("gene_set_fasta"),
      );
      expect(fastaIssue?.message).toMatch(/fasta/i);
    }
  });
});
