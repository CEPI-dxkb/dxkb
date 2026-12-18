import { dnaModels } from "@/lib/forms/gene-tree/gene-tree-shared";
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

  it("requires at least one sequence", () => {
    const result = viralGenomeTreeFormSchema.safeParse({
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
  describe("thresholds, sequence cap and model", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = viralGenomeTreeFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    it.each([
      ["trim_threshold", "Trim threshold must be a number between 0 and 1"],
      ["gap_threshold", "Gap threshold must be a number between 0 and 1"],
    ] as const)("rejects %s outside 0-1 or non-numeric", (field, message) => {
      for (const bad of ["1.5", "-0.1", "abc", ""]) {
        expect(issues({ [field]: bad })).toEqual([{ path: [field], message }]);
      }
      for (const good of ["0", "0.5", "1"]) {
        expect(issues({ [field]: good })).toEqual([]);
      }
    });

    it("allows 5000 sequences and rejects 5001", () => {
      const sequences = (count: number) =>
        Array.from({ length: count }, (_, i) => ({
          filename: `/ws/s${String(i)}.fa`,
          type: "feature_dna_fasta" as const,
        }));
      expect(issues({ sequences: sequences(5000) })).toEqual([]);
      expect(issues({ sequences: sequences(5001) })).toEqual([
        { path: ["sequences"], message: "Maximum of 5000 sequences allowed" },
      ]);
    });

    it("accepts every listed DNA model", () => {
      for (const { value } of dnaModels) {
        expect(issues({ substitution_model: value })).toEqual([]);
      }
    });

    it("rejects a protein substitution model", () => {
      expect(issues({ substitution_model: "LG" })).toEqual([
        {
          path: ["substitution_model"],
          message: "Substitution model LG is not valid for genome sequences",
        },
      ]);
    });
  });
});
