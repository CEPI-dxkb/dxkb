import {
  stabilinnatorAnalysisTypeOptions,
  stabilinnatorThemeOptions,
  transformStabilinnatorParams,
} from "../stabilinnator-form-utils";

const baseData = {
  input_file: "/ws/user/home/1abc.pdb",
  analysis_type: "both" as const,
  theme: "bvbrc" as const,
  output_path: "/ws/user/home",
  output_file: "stab-1",
};

describe("transformStabilinnatorParams", () => {
  it("returns exactly the five parameters the backend reads", () => {
    expect(transformStabilinnatorParams(baseData)).toEqual({
      input_file: "/ws/user/home/1abc.pdb",
      analysis_type: "both",
      theme: "bvbrc",
      output_path: "/ws/user/home",
      output_file: "stab-1",
    });
  });

  it("trims the path and name fields", () => {
    const result = transformStabilinnatorParams({
      ...baseData,
      input_file: "  /ws/user/home/1abc.pdb ",
      output_path: " /ws/user/home ",
      output_file: " stab-1 ",
    });
    expect(result).toMatchObject({
      input_file: "/ws/user/home/1abc.pdb",
      output_path: "/ws/user/home",
      output_file: "stab-1",
    });
  });

  it("never sends the parameters the form does not expose", () => {
    const result = transformStabilinnatorParams(baseData);
    expect(result).not.toHaveProperty("accelerator");
    expect(result).not.toHaveProperty("hidden_dim");
    expect(result).not.toHaveProperty("dry_run");
  });
});

describe("option lists", () => {
  it("lists the three analysis types with help text, both first", () => {
    expect(stabilinnatorAnalysisTypeOptions.map((o) => o.value)).toEqual([
      "both",
      "proline",
      "disulfide",
    ]);
    for (const option of stabilinnatorAnalysisTypeOptions) {
      expect(option.help.length).toBeGreaterThan(0);
    }
  });

  it("lists the two report themes", () => {
    expect(stabilinnatorThemeOptions.map((o) => o.value)).toEqual([
      "bvbrc",
      "editorial",
    ]);
  });
});
