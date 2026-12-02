import { describe, expect, it } from "vitest";

import {
  defaultVaxpipeFormValues,
  vaxpipeFormSchema,
  type VaxpipeFormData,
} from "../vaxpipe-form-schema";

const valid: VaxpipeFormData = {
  ...defaultVaxpipeFormValues,
  structure: "/user@bvbrc/home/3ft7.pdb",
  sample: "3ft7",
  rosetta_license_ack: true,
  output_path: "/user@bvbrc/home/out",
  output_file: "vaxpipe-3ft7",
};

function failingPaths(data: unknown): string[] {
  const result = vaxpipeFormSchema.safeParse(data);
  return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
}

describe("vaxpipeFormSchema", () => {
  it("accepts a complete form with the legacy defaults", () => {
    expect(vaxpipeFormSchema.safeParse(valid).success).toBe(true);
    expect(defaultVaxpipeFormValues).toEqual(
      expect.objectContaining({
        iterations: 200,
        mutations: 20,
        nstruct: 20,
        variants: ["esm", "pmpnn", "indes"],
        relax_seed: 1,
        seed_offset: 0,
        control_seed: 1,
        mutation_list_mode: "per_mutation",
        control_mode: "per_mutation",
      }),
    );
  });

  it("rejects the untouched defaults", () => {
    const paths = failingPaths(defaultVaxpipeFormValues);
    expect(paths).toEqual(
      expect.arrayContaining([
        "structure",
        "sample",
        "rosetta_license_ack",
        "output_path",
        "output_file",
      ]),
    );
  });

  it.each([
    ["iterations", 0],
    ["iterations", 501],
    ["iterations", 1.5],
    ["mutations", 0],
    ["mutations", 51],
    ["nstruct", 0],
    ["nstruct", 101],
  ])("rejects %s = %s", (field, value) => {
    expect(failingPaths({ ...valid, [field]: value })).toEqual([field]);
  });

  it("accepts the range boundaries", () => {
    expect(
      vaxpipeFormSchema.safeParse({
        ...valid,
        iterations: 1,
        mutations: 50,
        nstruct: 100,
      }).success,
    ).toBe(true);
  });

  it("requires at least one design method", () => {
    expect(failingPaths({ ...valid, variants: [] })).toEqual(["variants"]);
  });

  it("rejects an unknown design method", () => {
    expect(failingPaths({ ...valid, variants: ["pross"] })).toContain(
      "variants.0",
    );
  });

  it.each([
    ["a repeated method", ["esm", "esm"]],
    ["more methods than exist", ["esm", "pmpnn", "indes", "esm"]],
  ])("rejects %s", (_name, variants) => {
    const result = vaxpipeFormSchema.safeParse({ ...valid, variants });
    expect(result.success).toBe(false);
    expect(
      new Set(result.error?.issues.map((issue) => issue.path.join("."))),
    ).toEqual(new Set(["variants"]));
    expect(result.error?.issues[0]?.message).toBe(
      "Select each design method at most once",
    );
  });

  it("accepts each design method once, in any order", () => {
    expect(
      vaxpipeFormSchema.safeParse({
        ...valid,
        variants: ["indes", "esm", "pmpnn"],
      }).success,
    ).toBe(true);
  });

  it.each(["my sample", "a/b", "a\\b", "café", "a!b", "a#b", ".", ".."])(
    "rejects sample name %j",
    (sample) => {
      expect(failingPaths({ ...valid, sample })).toEqual(["sample"]);
    },
  );

  it("accepts the sample-name characters the pipeline allows", () => {
    expect(
      vaxpipeFormSchema.safeParse({ ...valid, sample: "3ft7_v2.1-a" }).success,
    ).toBe(true);
  });

  it.each(["a/b", ".hidden", "run#1", "run?1", "run%231", "50%"])(
    "rejects output name %j",
    (output_file) => {
      expect(failingPaths({ ...valid, output_file })).toEqual(["output_file"]);
    },
  );

  it("says which output-name characters are not allowed", () => {
    const result = vaxpipeFormSchema.safeParse({
      ...valid,
      output_file: "run#1",
    });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Output name cannot contain #, ? or %",
    ]);
  });

  it("accepts the output-name characters that are safe in a ws:// location", () => {
    expect(
      vaxpipeFormSchema.safeParse({ ...valid, output_file: "run_1-v2.final" })
        .success,
    ).toBe(true);
  });

  it.each([
    ["sample", "a".repeat(101)],
    ["output_file", "a".repeat(256)],
    ["structure", `/user@bvbrc/home/${"a".repeat(1010)}.pdb`],
    ["output_path", `/user@bvbrc/home/${"a".repeat(1010)}`],
  ])("rejects an over-long %s", (field, value) => {
    expect(failingPaths({ ...valid, [field]: value })).toEqual([field]);
  });

  it("accepts values at their length caps", () => {
    expect(
      vaxpipeFormSchema.safeParse({
        ...valid,
        sample: "a".repeat(100),
        output_file: "a".repeat(255),
        structure: `/${"a".repeat(1023)}`,
        output_path: `/${"a".repeat(1023)}`,
      }).success,
    ).toBe(true);
  });

  it("requires the Rosetta licence acknowledgement", () => {
    expect(failingPaths({ ...valid, rosetta_license_ack: false })).toEqual([
      "rosetta_license_ack",
    ]);
  });

  it("rejects an unknown run mode", () => {
    expect(failingPaths({ ...valid, control_mode: "sometimes" })).toEqual([
      "control_mode",
    ]);
  });
});
