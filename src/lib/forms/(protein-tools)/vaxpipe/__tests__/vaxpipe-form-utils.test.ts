import { describe, expect, it, vi } from "vitest";

import {
  controlModeSchema,
  defaultVaxpipeFormValues,
  maxSampleLength,
  mutationListModeSchema,
  vaxpipeFormSchema,
  type VaxpipeFormData,
} from "../vaxpipe-form-schema";
import {
  controlModeOptions,
  deriveSampleName,
  formatCount,
  modelCountNote,
  mutationListModeOptions,
  numberForInput,
  numberFromInput,
  seedFields,
  sortVariants,
  transformVaxpipeParams,
  vaxpipeJobCounts,
  vaxpipeRerunValues,
} from "../vaxpipe-form-utils";

const form: VaxpipeFormData = {
  ...defaultVaxpipeFormValues,
  structure: " /user@bvbrc/home/3ft7.pdb ",
  sample: " 3ft7 ",
  variants: ["esm", "indes"],
  rosetta_license_ack: true,
  output_path: " /user@bvbrc/home/out ",
  output_file: " vaxpipe-3ft7 ",
};

describe("deriveSampleName", () => {
  // Local time, so the stamp reads the same wherever the suite runs.
  const now = new Date(2026, 11, 3, 9, 5, 7);

  it.each([
    ["/user@bvbrc/home/3ft7.pdb", "3ft7_20261203-090507"],
    ["/user@bvbrc/home/my model.PDB", "my_model_20261203-090507"],
    ["/user@bvbrc/home/café.pdb", "caf__20261203-090507"],
    ["/user@bvbrc/home/complex.ent", "complex_20261203-090507"],
    // No file name to start from: the stamp alone is still a valid, distinct name.
    ["", "20261203-090507"],
  ])("%j gives %j", (path, expected) => {
    expect(deriveSampleName(path, now)).toBe(expected);
  });

  it("gives a different name to a pick a second later", () => {
    const path = "/user@bvbrc/home/3ft7.pdb";

    expect(deriveSampleName(path, new Date(2026, 11, 3, 9, 5, 8))).not.toBe(
      deriveSampleName(path, now),
    );
  });

  it("cuts a long file name so the name still passes the form's rules", () => {
    const name = deriveSampleName(`/user@bvbrc/home/${"a".repeat(300)}.pdb`, now);

    expect(name).toHaveLength(maxSampleLength);
    expect(name.endsWith("_20261203-090507")).toBe(true);
    expect(
      vaxpipeFormSchema.shape.sample.safeParse(name).success,
    ).toBe(true);
  });

  it("is valid for the form's rules for every kind of file name", () => {
    for (const path of ["/h/3ft7.pdb", "/h/my model.PDB", "/h/café.pdb", "/h/.pdb", ""]) {
      expect(
        vaxpipeFormSchema.shape.sample.safeParse(deriveSampleName(path, now))
          .success,
      ).toBe(true);
    }
  });

  it("defaults to the current time", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2027, 0, 2, 3, 4, 5));
      expect(deriveSampleName("/h/3ft7.pdb")).toBe("3ft7_20270102-030405");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("transformVaxpipeParams", () => {
  it("builds the backend parameter object explicitly", () => {
    expect(transformVaxpipeParams(form)).toEqual({
      structure: "/user@bvbrc/home/3ft7.pdb",
      sample: "3ft7",
      variants: ["esm", "indes"],
      iterations: 200,
      mutations: 20,
      nstruct: 20,
      chain: "A",
      relax_seed: 1,
      seed_offset: 0,
      control_seed: 1,
      mutation_list_mode: "per_mutation",
      control_mode: "per_mutation",
      output_path: "/user@bvbrc/home/out",
      output_file: "vaxpipe-3ft7",
    });
  });

  it("sends the design methods in pipeline order whatever order they were ticked", () => {
    expect(
      transformVaxpipeParams({ ...form, variants: ["indes", "esm"] }).variants,
    ).toEqual(["esm", "indes"]);
  });

  it("never sends the UI-only licence acknowledgement", () => {
    expect(transformVaxpipeParams(form)).not.toHaveProperty(
      "rosetta_license_ack",
    );
  });
});

describe("sortVariants", () => {
  it("orders by esm, pmpnn, indes and drops duplicates", () => {
    expect(sortVariants(["indes", "pmpnn", "esm"])).toEqual([
      "esm",
      "pmpnn",
      "indes",
    ]);
    expect(sortVariants(["indes", "indes"])).toEqual(["indes"]);
    expect(sortVariants([])).toEqual([]);
  });
});

describe("vaxpipeJobCounts", () => {
  const base = { iterations: 200, mutations: 20, nstruct: 20 };
  const allMethods = ["esm", "pmpnn", "indes"] as const;

  // Vectors measured on the live screen, so the formula is pinned to what users saw.
  it.each([
    [allMethods, base, 600, 2400],
    [allMethods, { iterations: 500, mutations: 50, nstruct: 100 }, 1500, 30000],
    [allMethods, { iterations: 1, mutations: 1, nstruct: 1 }, 3, 6],
    [["esm", "indes"] as const, base, 400, 1600],
    [["indes"] as const, base, 200, 800],
    // A duplicate is submitted once (sortVariants dedupes), so it counts once.
    [["esm", "esm", "indes"] as const, base, 400, 1600],
  ])("counts for %j %j", (variants, sizes, samplingJobs, designModels) => {
    expect(vaxpipeJobCounts({ variants: [...variants], ...sizes })).toEqual({
      samplingJobs,
      designModels,
    });
  });

  it.each([
    ["no method ticked", { variants: [], ...base }],
    ["iterations over the limit", { variants: [...allMethods], ...base, iterations: 501 }],
    ["iterations below the limit", { variants: [...allMethods], ...base, iterations: 0 }],
    ["a fractional value", { variants: [...allMethods], ...base, iterations: 1.5 }],
    ["a negative value", { variants: [...allMethods], ...base, iterations: -5 }],
    ["mutations over the limit", { variants: [...allMethods], ...base, mutations: 51 }],
    ["nstruct over the limit", { variants: [...allMethods], ...base, nstruct: 101 }],
  ])("has no counts for %s", (_label, data) => {
    expect(vaxpipeJobCounts(data)).toBeNull();
  });

  it("formats counts with a thousands separator", () => {
    expect(formatCount(30000)).toBe("30,000");
  });
});

describe("modelCountNote", () => {
  it("is silent in reference mode, where the count is exact", () => {
    expect(modelCountNote("per_mutation")).toBeNull();
  });

  it("labels the count as the reference-mode figure when the control is shared", () => {
    expect(modelCountNote("once_per_run")).toBe(
      "reference-mode count; fewer with one shared control",
    );
  });
});

describe("vaxpipeRerunValues", () => {
  it("coerces the stringly-typed numbers a past job stores", () => {
    expect(
      vaxpipeRerunValues({
        iterations: "150",
        mutations: 10,
        nstruct: "5",
        relax_seed: "2",
        seed_offset: "1000",
        control_seed: 3,
      }),
    ).toEqual({
      iterations: 150,
      mutations: 10,
      nstruct: 5,
      relax_seed: 2,
      seed_offset: 1000,
      control_seed: 3,
    });
  });

  it("keeps only known design methods and modes", () => {
    expect(
      vaxpipeRerunValues({
        variants: ["esm", "pross", "pmpnn"],
        mutation_list_mode: "batched",
        control_mode: "bogus",
      }),
    ).toEqual({ variants: ["esm", "pmpnn"], mutation_list_mode: "batched" });
  });

  it("accepts a single variant string and ignores garbage numbers", () => {
    expect(
      vaxpipeRerunValues({ variants: "indes", iterations: "abc", nstruct: "" }),
    ).toEqual({ variants: ["indes"] });
  });

  it("does not carry the licence acknowledgement over", () => {
    expect(vaxpipeRerunValues({ rosetta_license_ack: true })).toEqual({});
  });
});

describe("numberFromInput / numberForInput", () => {
  it("stores an emptied box as NaN and hands NaN back to the box as empty", () => {
    expect(numberFromInput(undefined)).toBeNaN();
    expect(numberForInput(numberFromInput(undefined))).toBeUndefined();
  });

  it("passes a typed number, including 0, through unchanged", () => {
    expect(numberFromInput(0)).toBe(0);
    expect(numberFromInput(150)).toBe(150);
    expect(numberForInput(0)).toBe(0);
    expect(numberForInput(150)).toBe(150);
  });
});

describe("page option lists", () => {
  it("lists the seed fields as backend keys, in display order", () => {
    expect(seedFields.map((field) => field.name)).toEqual([
      "relax_seed",
      "seed_offset",
      "control_seed",
    ]);
    expect(
      seedFields.every((field) => field.name in defaultVaxpipeFormValues),
    ).toBe(true);
  });

  it("offers exactly the values the schema accepts", () => {
    expect(mutationListModeOptions.map((option) => option.value)).toEqual(
      mutationListModeSchema.options,
    );
    expect(controlModeOptions.map((option) => option.value)).toEqual(
      controlModeSchema.options,
    );
  });
});
