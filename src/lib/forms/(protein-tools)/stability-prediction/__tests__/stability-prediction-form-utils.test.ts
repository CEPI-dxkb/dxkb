import type { StabilityPredictionFormData } from "../stability-prediction-form-schema";
import {
  batchSize,
  distanceOptions,
  encodeSsPenalty,
  modeOptions,
  splitChains,
  thresholdOptions,
  transformStabilityPredictionParams,
} from "../stability-prediction-form-utils";

const baseData: StabilityPredictionFormData = {
  pdb_source: "pdb_id",
  pdb_id: "1UBQ",
  pdb_file: "",
  mode: "epistatic",
  chains: "",
  threshold: "100",
  distance: "100",
  ss_penalty: true,
  output_path: "/user@patricbrc.org/home",
  output_file: "ubq-stability",
};

describe("option lists", () => {
  it("offers the three ThermoMPNN modes, epistatic last as in legacy", () => {
    expect(modeOptions.map((option) => option.value)).toEqual([
      "single",
      "additive",
      "epistatic",
    ]);
  });

  it("offers legacy's threshold and distance cutoffs as strings", () => {
    expect(thresholdOptions).toEqual([
      "-0.5",
      "0.1",
      "0.25",
      "0.5",
      "0.75",
      "1",
      "2.5",
      "5",
      "100",
    ]);
    expect(distanceOptions).toEqual([
      "-0.5",
      "5",
      "10",
      "15",
      "20",
      "25",
      "50",
      "100",
    ]);
  });

  it("uses legacy's batch size of 256", () => {
    expect(batchSize).toBe(256);
  });
});

describe("splitChains", () => {
  it("returns an empty string for blank input", () => {
    expect(splitChains("")).toBe("");
    expect(splitChains("   ")).toBe("");
  });

  it("trims a single chain", () => {
    expect(splitChains(" A ")).toBe("A");
  });

  it("normalizes comma and whitespace separators to single spaces", () => {
    expect(splitChains("A,B")).toBe("A B");
    expect(splitChains("A, B  C")).toBe("A B C");
    expect(splitChains(" A ,, B ")).toBe("A B");
  });
});

describe("encodeSsPenalty", () => {
  it("encodes the checkbox as the string legacy sends", () => {
    expect(encodeSsPenalty(true)).toBe("true");
    expect(encodeSsPenalty(false)).toBe("false");
  });
});

describe("transformStabilityPredictionParams", () => {
  it("sends a trimmed, upper-cased pdb_id and no pdb for the PDB ID source", () => {
    const result = transformStabilityPredictionParams({
      ...baseData,
      pdb_id: " 1ubq ",
      pdb_file: "/ws/leftover.pdb",
    });

    expect(result.pdb_id).toBe("1UBQ");
    expect(result).not.toHaveProperty("pdb");
  });

  it("sends the workspace path as pdb and no pdb_id for the PDB file source", () => {
    const result = transformStabilityPredictionParams({
      ...baseData,
      pdb_source: "pdb_file",
      pdb_id: "1UBQ",
      pdb_file: " /user/ws/1ubq.pdb ",
    });

    expect(result.pdb).toBe("/user/ws/1ubq.pdb");
    expect(result).not.toHaveProperty("pdb_id");
  });

  it("never sends the form-only pdb_source or pdb_file keys", () => {
    for (const pdb_source of ["pdb_id", "pdb_file"] as const) {
      const result = transformStabilityPredictionParams({
        ...baseData,
        pdb_source,
        pdb_file: "/user/ws/1ubq.pdb",
      });

      expect(result).not.toHaveProperty("pdb_source");
      expect(result).not.toHaveProperty("pdb_file");
    }
  });

  it("always sends batch_size 256", () => {
    expect(transformStabilityPredictionParams(baseData).batch_size).toBe(256);
  });

  it("sends threshold and distance as numbers", () => {
    const result = transformStabilityPredictionParams({
      ...baseData,
      threshold: "100",
      distance: "-0.5",
    });

    expect(result.threshold).toBe(100);
    expect(result.distance).toBe(-0.5);
  });

  it("trims chains and the output fields", () => {
    const result = transformStabilityPredictionParams({
      ...baseData,
      chains: " A, B ",
      output_path: "  /user@patricbrc.org/home  ",
      output_file: "  ubq-stability  ",
    });

    expect(result.chains).toBe("A B");
    expect(result.output_path).toBe("/user@patricbrc.org/home");
    expect(result.output_file).toBe("ubq-stability");
  });

  it("sends an empty chains string when none is given", () => {
    expect(transformStabilityPredictionParams(baseData).chains).toBe("");
  });

  it("passes the mode through", () => {
    expect(
      transformStabilityPredictionParams({ ...baseData, mode: "single" }).mode,
    ).toBe("single");
  });

  it("encodes ss_penalty through encodeSsPenalty", () => {
    expect(
      transformStabilityPredictionParams({ ...baseData, ss_penalty: true })
        .ss_penalty,
    ).toBe(encodeSsPenalty(true));
    expect(
      transformStabilityPredictionParams({ ...baseData, ss_penalty: false })
        .ss_penalty,
    ).toBe(encodeSsPenalty(false));
  });

  it("builds the whole legacy start_app2 parameter object for a PDB ID run", () => {
    expect(transformStabilityPredictionParams(baseData)).toEqual({
      output_path: "/user@patricbrc.org/home",
      output_file: "ubq-stability",
      mode: "epistatic",
      chains: "",
      threshold: 100,
      distance: 100,
      ss_penalty: "true",
      batch_size: 256,
      pdb_id: "1UBQ",
    });
  });
});
