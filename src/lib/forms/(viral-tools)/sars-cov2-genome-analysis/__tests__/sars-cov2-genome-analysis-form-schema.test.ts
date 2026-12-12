import {
  sarsCov2GenomeAnalysisFormSchema,
  defaultSarsCov2GenomeAnalysisFormValues,
} from "../sars-cov2-genome-analysis-form-schema";

const validPayload = {
  ...defaultSarsCov2GenomeAnalysisFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "sars-1",
  my_label: "isolate-1",
  paired_end_libs: [
    {
      _id: "lib-1",
      _type: "paired" as const,
      read1: "/ws/r1.fq",
      read2: "/ws/r2.fq",
      platform: "illumina" as const,
    },
  ],
};

describe("sarsCov2GenomeAnalysisFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = sarsCov2GenomeAnalysisFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a reads form with no libraries of any kind", () => {
    const result = sarsCov2GenomeAnalysisFormSchema.safeParse({
      ...validPayload,
      input_type: "reads" as const,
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
    const result = sarsCov2GenomeAnalysisFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid recipe enum", () => {
    const result = sarsCov2GenomeAnalysisFormSchema.safeParse({
      ...validPayload,
      recipe: "not-a-recipe",
    });
    expect(result.success).toBe(false);
  });
  describe("contigs, label and platform rules", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = sarsCov2GenomeAnalysisFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    it("requires a contigs path when starting with assembled contigs", () => {
      expect(
        issues({ input_type: "contigs", paired_end_libs: [], contigs: "  " }),
      ).toEqual([
        {
          path: ["contigs"],
          message: "Contigs file is required when starting with Assembled Contigs",
        },
      ]);
      expect(
        issues({
          input_type: "contigs",
          paired_end_libs: [],
          contigs: "/ws/c.fa",
        }),
      ).toEqual([]);
    });

    it.each(["a/b", "a\\b"])("rejects a slash in My Label %s", (label) => {
      expect(issues({ my_label: label })).toEqual([
        { path: ["my_label"], message: "Slashes are not allowed in My Label" },
      ]);
    });

    it.each([
      ["paired_end_libs", "paired"],
      ["single_end_libs", "single"],
    ] as const)("requires a platform on a %s library", (list, type) => {
      const lib = {
        _id: "lib-x",
        _type: type,
        read1: "/ws/r1.fq",
        read2: "/ws/r2.fq",
        read: "/ws/r.fq",
      };
      expect(issues({ paired_end_libs: [], [list]: [lib] })).toContainEqual({
        path: [list, 0, "platform"],
        message: "Platform is required for paired and single library types",
      });
    });
  });
});
