import { dnaModels, proteinModels } from "@/lib/forms/gene-tree/gene-tree-shared";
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
  describe("alphabet cross checks", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = geneProteinTreeFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    it("rejects a protein FASTA sequence on a DNA tree at its own index", () => {
      expect(
        issues({
          alphabet: "DNA",
          substitution_model: "GTR",
          sequences: [
            { filename: "/ws/a.fa", type: "aligned_dna_fasta" },
            { filename: "/ws/b.fa", type: "feature_protein_fasta" },
          ],
        }),
      ).toEqual([
        {
          path: ["sequences", 1, "type"],
          message:
            "Sequence type feature_protein_fasta does not match selected alphabet DNA",
        },
      ]);
    });

    it("rejects a DNA FASTA sequence on a protein tree", () => {
      expect(
        issues({
          alphabet: "Protein",
          substitution_model: "LG",
          sequences: [{ filename: "/ws/a.fa", type: "aligned_dna_fasta" }],
        }),
      ).toEqual([
        {
          path: ["sequences", 0, "type"],
          message:
            "Sequence type aligned_dna_fasta does not match selected alphabet Protein",
        },
      ]);
    });

    it("accepts a feature group under either alphabet", () => {
      expect(
        issues({ alphabet: "DNA", substitution_model: "GTR" }),
      ).toEqual([]);
      expect(
        issues({ alphabet: "Protein", substitution_model: "LG" }),
      ).toEqual([]);
    });

    it.each([
      ["DNA", dnaModels],
      ["Protein", proteinModels],
    ] as const)("accepts every listed %s model", (alphabet, models) => {
      for (const { value } of models) {
        expect(issues({ alphabet, substitution_model: value })).toEqual([]);
      }
    });

    it("rejects a protein model on a DNA tree", () => {
      expect(issues({ alphabet: "DNA", substitution_model: "LG" })).toEqual([
        {
          path: ["substitution_model"],
          message: "Substitution model LG is not valid for DNA sequences",
        },
      ]);
    });

    it("rejects a DNA model on a protein tree", () => {
      expect(
        issues({ alphabet: "Protein", substitution_model: "GTR" }),
      ).toEqual([
        {
          path: ["substitution_model"],
          message: "Substitution model GTR is not valid for Protein sequences",
        },
      ]);
    });
  });
});
