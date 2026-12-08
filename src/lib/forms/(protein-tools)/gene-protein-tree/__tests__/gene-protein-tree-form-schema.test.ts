import {
  geneProteinTreeFormSchema,
  defaultGeneProteinTreeFormValues,
} from "../gene-protein-tree-form-schema";

const validPayload = {
  ...defaultGeneProteinTreeFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "gpt-1",
  sequences: [
    { filename: "/ws/seqs.fasta", type: "feature_group" as const },
  ],
};

describe("geneProteinTreeFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = geneProteinTreeFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires at least one sequence", () => {
    const result = geneProteinTreeFormSchema.safeParse({
      ...validPayload,
      sequences: [],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["sequences"],
        message: "At least one sequence must be selected",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = geneProteinTreeFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid recipe enum", () => {
    const result = geneProteinTreeFormSchema.safeParse({
      ...validPayload,
      recipe: "not-a-recipe",
    });
    expect(result.success).toBe(false);
  });
});
