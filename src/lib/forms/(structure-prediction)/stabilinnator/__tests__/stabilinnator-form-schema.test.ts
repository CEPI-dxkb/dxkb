import {
  defaultStabilinnatorFormValues,
  stabilinnatorFormSchema,
} from "../stabilinnator-form-schema";

const validPayload = {
  ...defaultStabilinnatorFormValues,
  input_file: "/e2e-test-user@patricbrc.org/home/1abc.pdb",
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "stab-1",
};

describe("stabilinnatorFormSchema", () => {
  it("accepts a filled-out payload", () => {
    expect(stabilinnatorFormSchema.safeParse(validPayload).success).toBe(true);
  });

  it("defaults to both analyses and the bvbrc theme", () => {
    expect(defaultStabilinnatorFormValues).toMatchObject({
      analysis_type: "both",
      theme: "bvbrc",
      input_file: "",
    });
  });

  it("requires a structure file", () => {
    const result = stabilinnatorFormSchema.safeParse({
      ...validPayload,
      input_file: "  ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["input_file"],
        message: "Protein structure is required",
      }),
    ]);
  });

  it.each(["output_path", "output_file"] as const)("rejects an empty %s", (key) => {
    expect(
      stabilinnatorFormSchema.safeParse({ ...validPayload, [key]: "" }).success,
    ).toBe(false);
  });

  it.each(["output_path", "output_file"] as const)(
    "rejects a whitespace-only %s",
    (key) => {
      expect(
        stabilinnatorFormSchema.safeParse({ ...validPayload, [key]: "   " })
          .success,
      ).toBe(false);
    },
  );

  it("rejects an unknown analysis type and theme", () => {
    expect(
      stabilinnatorFormSchema.safeParse({ ...validPayload, analysis_type: "all" })
        .success,
    ).toBe(false);
    expect(
      stabilinnatorFormSchema.safeParse({ ...validPayload, theme: "dark" })
        .success,
    ).toBe(false);
  });
});
