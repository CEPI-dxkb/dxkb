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

  it.each(["a/b", ".hidden"])("rejects output name %j", (output_file) => {
    expect(failingPaths({ ...valid, output_file })).toEqual(["output_file"]);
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
