import {
  sarsCov2WastewaterAnalysisFormSchema,
  defaultSarsCov2WastewaterAnalysisFormValues,
} from "../sars-cov2-wastewater-analysis-form-schema";

const validPayload = {
  ...defaultSarsCov2WastewaterAnalysisFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "ww-1",
  paired_end_libs: [
    {
      _id: "lib-1",
      _type: "paired" as const,
      read1: "/ws/r1.fq",
      read2: "/ws/r2.fq",
      sample_id: "sample-1",
    },
  ],
};

describe("sarsCov2WastewaterAnalysisFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = sarsCov2WastewaterAnalysisFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("rejects a reads form with no libraries of any kind", () => {
    const result = sarsCov2WastewaterAnalysisFormSchema.safeParse({
      ...validPayload,
      paired_end_libs: [],
      single_end_libs: [],
      srr_libs: [],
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
    const result = sarsCov2WastewaterAnalysisFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid recipe enum", () => {
    const result = sarsCov2WastewaterAnalysisFormSchema.safeParse({
      ...validPayload,
      recipe: "not-a-recipe",
    });
    expect(result.success).toBe(false);
  });
  describe("sample_level_date", () => {
    const message = "Sample date must be a valid MM/DD/YYYY (year 2000–2099)";

    function issues(overrides: Record<string, unknown>) {
      const result = sarsCov2WastewaterAnalysisFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    const pairedWith = (date: string | undefined) => ({
      paired_end_libs: [{ ...validPayload.paired_end_libs[0], sample_level_date: date }],
    });

    it("accepts real calendar dates, a blank date and no date", () => {
      for (const good of ["01/31/2024", "02/29/2024", "02/29/2000", "12/31/2099", " 06/15/2024 ", "", undefined]) {
        expect(issues(pairedWith(good))).toEqual([]);
      }
    });

    it.each([
      ["13/01/2024", "a month above 12"],
      ["00/10/2024", "month zero"],
      ["04/31/2024", "a day past the end of the month"],
      ["02/29/2023", "Feb 29 in a non-leap year"],
      ["01/00/2024", "day zero"],
      ["01/15/1999", "a year before 2000"],
      ["01/15/2100", "a year after 2099"],
      ["1/5/2024", "unpadded parts"],
      ["2024-01-15", "ISO format"],
      ["01/15/2024 extra", "trailing text"],
    ])("rejects %s (%s)", (date) => {
      expect(issues(pairedWith(date))).toEqual([
        { path: ["paired_end_libs", 0, "sample_level_date"], message },
      ]);
    });

    it("reports the bad row index of single-end libraries", () => {
      const single = (id: string, date: string) => ({
        _id: id,
        _type: "single" as const,
        read: "/ws/r.fq",
        sample_id: id,
        sample_level_date: date,
      });
      expect(
        issues({
          paired_end_libs: [],
          single_end_libs: [single("a", "01/01/2024"), single("b", "02/30/2024")],
        }),
      ).toEqual([
        { path: ["single_end_libs", 1, "sample_level_date"], message },
      ]);
    });

    it("reports the bad row index of SRA libraries", () => {
      expect(
        issues({
          paired_end_libs: [],
          srr_libs: [
            { srr_accession: "SRR1", sample_id: "SRR1", sample_level_date: "01/01/2024" },
            { srr_accession: "SRR2", sample_id: "SRR2", sample_level_date: "99/99/9999" },
          ],
        }),
      ).toEqual([{ path: ["srr_libs", 1, "sample_level_date"], message }]);
    });
  });
});
