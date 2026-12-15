import {
  msaSnpAnalysisFormSchema,
  defaultMsaSnpAnalysisFormValues,
} from "../msa-snp-analysis-form-schema";

const validPayload = {
  ...defaultMsaSnpAnalysisFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "msa-1",
  feature_groups: "/ws/group",
};

describe("msaSnpAnalysisFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = msaSnpAnalysisFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires a feature group for the feature group input type", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      input_status: "unaligned",
      input_type: "input_feature_group",
      feature_groups: " ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["feature_groups"],
        message: "Feature group is required",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid aligner enum", () => {
    const result = msaSnpAnalysisFormSchema.safeParse({
      ...validPayload,
      aligner: "not-an-aligner",
    });
    expect(result.success).toBe(false);
  });
  describe("reference and input compatibility", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = msaSnpAnalysisFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    const fastaInput = {
      input_type: "input_fasta",
      fasta_files: [{ file: "/ws/a.fa", type: "feature_dna_fasta" }],
    };
    const genomeGroupInput = {
      input_type: "input_genome_group",
      select_genomegroup: ["/ws/Genome Groups/g1"],
    };

    it("requires an input type for unaligned sequences", () => {
      expect(issues({ input_type: undefined })).toEqual([
        {
          path: ["input_type"],
          message: "Input type is required for unaligned sequences",
        },
      ]);
    });

    it("requires an alphabet for a feature group", () => {
      expect(issues({ alphabet: undefined })).toEqual([
        {
          path: ["alphabet"],
          message: "Alphabet (DNA or Protein) is required for feature groups",
        },
      ]);
    });

    it("rejects a genome ID reference with a FASTA input", () => {
      expect(
        issues({ ...fastaInput, ref_type: "genome_id", ref_string: "83332.1" }),
      ).toEqual([
        {
          path: ["ref_type"],
          message: "Genome ID reference is only available for genome groups",
        },
      ]);
    });

    it("accepts a genome ID reference with a genome group", () => {
      expect(
        issues({
          ...genomeGroupInput,
          ref_type: "genome_id",
          ref_string: "83332.1",
        }),
      ).toEqual([]);
    });

    it("requires the reference id text for a genome ID reference", () => {
      expect(
        issues({ ...genomeGroupInput, ref_type: "genome_id", ref_string: " " }),
      ).toEqual([{ path: ["ref_string"], message: "Genome ID is required" }]);
    });

    it("rejects a feature ID reference with a FASTA input", () => {
      expect(
        issues({ ...fastaInput, ref_type: "feature_id", ref_string: "peg.1" }),
      ).toEqual([
        {
          path: ["ref_type"],
          message:
            "Feature ID reference is only available for feature groups or genome groups",
        },
      ]);
    });

    it("rejects a first-sequence reference with a feature group", () => {
      expect(issues({ ref_type: "first" })).toEqual([
        {
          path: ["ref_type"],
          message:
            "First sequence reference is only available for FASTA files or input sequences",
        },
      ]);
    });

    it("requires the sequence text for a string reference", () => {
      expect(issues({ ref_type: "string", ref_string: "" })).toEqual([
        { path: ["ref_string"], message: "Reference sequence is required" },
      ]);
    });

    it("requires an aligned FASTA file for aligned input", () => {
      expect(
        issues({ input_status: "aligned", fasta_files: [], ref_type: "none" }),
      ).toEqual([
        { path: ["fasta_files"], message: "Aligned FASTA file is required" },
      ]);
    });

    it("limits aligned input to the None and First sequence references", () => {
      const aligned = {
        input_status: "aligned",
        fasta_files: [{ file: "/ws/a.fa", type: "aligned_dna_fasta" }],
      };
      expect(issues({ ...aligned, ref_type: "first" })).toEqual([]);
      expect(issues({ ...aligned, ref_type: "string", ref_string: "ACGT" })).toEqual(
        [
          {
            path: ["ref_type"],
            message:
              "For aligned sequences, only 'None' or 'First sequence' reference types are allowed",
          },
        ],
      );
    });

    it("rejects a strategy with the Muscle aligner", () => {
      expect(issues({ aligner: "Muscle", strategy: "linsi" })).toEqual([
        {
          path: ["strategy"],
          message: "Strategy is only available for Mafft aligner",
        },
      ]);
      expect(issues({ aligner: "Muscle", strategy: undefined })).toEqual([]);
    });
  });
});
