import {
  defaultStabilityPredictionFormValues,
  stabilityPredictionFormSchema,
} from "../stability-prediction-form-schema";
import {
  distanceOptions,
  thresholdOptions,
} from "../stability-prediction-form-utils";

const validPayload = {
  ...defaultStabilityPredictionFormValues,
  pdb_source: "pdb_id" as const,
  pdb_id: "1UBQ",
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "ubq-stability",
};

describe("stabilityPredictionFormSchema", () => {
  it("defaults to the PDB ID source with legacy's mode, cutoffs and SS penalty", () => {
    expect(defaultStabilityPredictionFormValues).toEqual({
      pdb_source: "pdb_id",
      pdb_id: "",
      pdb_file: "",
      mode: "epistatic",
      chains: "",
      threshold: "100",
      distance: "100",
      ss_penalty: true,
      output_path: "",
      output_file: "",
    });
  });

  it("safeParse succeeds for a filled-out PDB ID payload", () => {
    const result = stabilityPredictionFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("safeParse succeeds for a filled-out PDB file payload", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_source: "pdb_file",
      pdb_id: "",
      pdb_file: "/e2e-test-user@patricbrc.org/home/1ubq.pdb",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an empty output_path", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      output_path: "",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["output_path"],
        message: "Output folder is required",
      }),
    ]);
  });

  it("rejects an empty output_file", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      output_file: "  ",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["output_file"],
        message: "Output name is required",
      }),
    ]);
  });

  it("asks for a PDB ID when the PDB ID source is empty", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_id: "",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["pdb_id"],
        message: "PDB ID is required",
      }),
    ]);
  });

  it.each(["12", "1UB!", "ABCD", "1UBQX"])(
    "rejects %s as an invalid PDB ID",
    (pdbId) => {
      const result = stabilityPredictionFormSchema.safeParse({
        ...validPayload,
        pdb_id: pdbId,
      });
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ["pdb_id"],
          message:
            "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ",
        }),
      ]);
    },
  );

  it("accepts a lower-case PDB ID with surrounding whitespace", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_id: " 1ubq ",
    });
    expect(result.success).toBe(true);
  });

  it("asks for a workspace file when the PDB file source is empty", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_source: "pdb_file",
      pdb_file: "",
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["pdb_file"],
        message: "PDB file is required",
      }),
    ]);
  });

  it("ignores a bad leftover pdb_id when the PDB file source is chosen", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_source: "pdb_file",
      pdb_id: "1UB!",
      pdb_file: "/e2e-test-user@patricbrc.org/home/1ubq.pdb",
    });
    expect(result.success).toBe(true);
  });

  it("ignores a leftover pdb_file when the PDB ID source is chosen", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      pdb_source: "pdb_id",
      pdb_id: "1UBQ",
      pdb_file: "/user/ws/old.pdb",
    });
    expect(result.success).toBe(true);
  });

  it.each(thresholdOptions)("accepts the threshold option %s", (threshold) => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      threshold,
    });
    expect(result.success).toBe(true);
  });

  it.each(["", "abc", "3", "0"])("rejects %j as a threshold", (threshold) => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      threshold,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["threshold"],
        message: "Select a threshold",
      }),
    ]);
  });

  it.each(distanceOptions)("accepts the distance option %s", (distance) => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      distance,
    });
    expect(result.success).toBe(true);
  });

  it.each(["", "abc", "3", "0"])("rejects %j as a distance", (distance) => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      distance,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["distance"],
        message: "Select a distance",
      }),
    ]);
  });

  it("rejects a mode outside the enum", () => {
    const result = stabilityPredictionFormSchema.safeParse({
      ...validPayload,
      mode: "triple",
    });
    expect(result.success).toBe(false);
  });
});
