import {
  metaCatsFormSchema,
  defaultMetaCatsFormValues,
} from "../meta-cats-form-schema";

const validPayload = {
  ...defaultMetaCatsFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "mc-1",
  auto_groups: [
    {
      id: "row-1",
      patric_id: "fig|83332.111.peg.1",
      metadata: "host_name",
      group: "groupA",
      genome_id: "83332.111",
    },
    {
      id: "row-2",
      patric_id: "fig|83333.111.peg.1",
      metadata: "host_name",
      group: "groupB",
      genome_id: "83333.111",
    },
  ],
};

describe("metaCatsFormSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = metaCatsFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires at least one feature group for the auto input type", () => {
    const result = metaCatsFormSchema.safeParse({
      ...validPayload,
      input_type: "auto",
      auto_groups: [],
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["auto_groups"],
        message: "At least one feature group must be added",
      }),
    ]);
  });

  it("safeParse rejects empty output_path", () => {
    const result = metaCatsFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects an invalid input_type enum", () => {
    const result = metaCatsFormSchema.safeParse({
      ...validPayload,
      input_type: "not-a-real-input",
    });
    expect(result.success).toBe(false);
  });
  describe("group bounds and input modes", () => {
    function issues(overrides: Record<string, unknown>) {
      const result = metaCatsFormSchema.safeParse({
        ...validPayload,
        ...overrides,
      });
      return (result.error?.issues ?? []).map((issue) => ({
        path: issue.path,
        message: issue.message,
      }));
    }

    const autoRow = (n: number, group: string) => ({
      id: `row-${String(n)}`,
      patric_id: `fig|${String(n)}.1.peg.1`,
      metadata: "host_name",
      group,
      genome_id: `${String(n)}.1`,
    });

    it("rejects a p-value of 0", () => {
      expect(issues({ p_value: 0 })).toEqual([
        { path: ["p_value"], message: "P-value must be between 0 and 1" },
      ]);
    });

    it("needs two distinct auto groups, however many rows there are", () => {
      expect(
        issues({ auto_groups: [autoRow(1, "A"), autoRow(2, "A")] }),
      ).toEqual([
        { path: ["auto_groups"], message: "At least 2 different groups are required" },
      ]);
    });

    it("accepts ten distinct auto groups and rejects eleven", () => {
      const rows = (count: number) =>
        Array.from({ length: count }, (_, i) => autoRow(i, `g${String(i)}`));
      expect(issues({ auto_groups: rows(10) })).toEqual([]);
      expect(issues({ auto_groups: rows(11) })).toEqual([
        { path: ["auto_groups"], message: "Maximum 10 groups are allowed" },
      ]);
    });

    it("requires feature groups in groups mode", () => {
      expect(issues({ input_type: "groups", groups: [] })).toEqual([
        { path: ["groups"], message: "At least one feature group must be selected" },
      ]);
    });

    it("needs two feature groups in groups mode and allows at most ten", () => {
      const paths = (count: number) =>
        Array.from({ length: count }, (_, i) => `/u/home/fg${String(i)}`);
      expect(issues({ input_type: "groups", groups: paths(1) })).toEqual([
        { path: ["groups"], message: "At least 2 feature groups are required" },
      ]);
      expect(issues({ input_type: "groups", groups: paths(10) })).toEqual([]);
      expect(issues({ input_type: "groups", groups: paths(11) })).toEqual([
        { path: ["groups"], message: "Maximum 10 feature groups are allowed" },
      ]);
    });

    it("requires both the alignment and the group file in files mode", () => {
      expect(
        issues({ input_type: "files", alignment_file: "", group_file: "  " }),
      ).toEqual([
        { path: ["alignment_file"], message: "Alignment file is required" },
        { path: ["group_file"], message: "Group file is required" },
      ]);
      expect(
        issues({
          input_type: "files",
          alignment_file: "/u/home/aln.fa",
          group_file: "/u/home/groups.txt",
        }),
      ).toEqual([]);
    });
  });
});
