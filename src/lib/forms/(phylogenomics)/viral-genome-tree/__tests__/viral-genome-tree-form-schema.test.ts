import {
  viralGenomeTreeFormSchema,
  defaultViralGenomeTreeFormValues,
} from "../viral-genome-tree-form-schema";

const validPayload = {
  ...defaultViralGenomeTreeFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "vgt-1",
  sequences: [
    { filename: "/ws/seqs.fasta", type: "genome_group" as const },
  ],
};

describe("viralGenomeTreeFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = viralGenomeTreeFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("safeParse fails on the empty default payload (no genomes, empty paths)", () => {
    const result = viralGenomeTreeFormSchema.safeParse(
      defaultViralGenomeTreeFormValues,
    );
    expect(result.success).toBe(false);
  });

  it.each(["output_path", "output_file"] as const)(
    "safeParse rejects empty %s",
    (field) => {
      const result = viralGenomeTreeFormSchema.safeParse({
        ...validPayload,
        [field]: "",
      });
      expect(result.success).toBe(false);
    },
  );
});
