import {
  defaultFrustrampnnFormValues,
  frustrampnnChainsPattern,
  frustrampnnFormSchema,
  frustrampnnWeightOptions,
  pdbSourceSchema,
} from "../frustrampnn-form-schema";

const pdbIdFormatMessage =
  "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ";
const chainsMessage =
  "Enter single-character chain IDs separated by spaces, for example A C. Leave empty for all chains";

const validIdPayload = {
  ...defaultFrustrampnnFormValues,
  pdb_id: "1UBQ",
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "frustrampnn-1",
};

const validFilePayload = {
  ...validIdPayload,
  pdb_source: "pdb_file" as const,
  pdb_id: "",
  pdb: "/e2e-test-user@patricbrc.org/home/1ubq.pdb",
};

function issuesFor(payload: unknown) {
  const result = frustrampnnFormSchema.safeParse(payload);
  return result.error?.issues ?? [];
}

describe("frustrampnnFormSchema defaults", () => {
  it("starts in PDB ID mode with fireprot weights and empty fields", () => {
    expect(defaultFrustrampnnFormValues).toEqual({
      pdb_source: "pdb_id",
      pdb_id: "",
      pdb: "",
      weights: "fireprot",
      chains: "",
      output_path: "",
      output_file: "",
    });
  });

  it("rejects the defaults because the PDB ID is empty", () => {
    const issues = issuesFor(defaultFrustrampnnFormValues);
    expect(issues).toContainEqual(
      expect.objectContaining({
        path: ["pdb_id"],
        message: "PDB ID is required",
      }),
    );
    // An empty ID gets the required message only, not the format one as well.
    expect(
      issues.filter((issue) => issue.path[0] === "pdb_id"),
    ).toHaveLength(1);
  });

  it("offers the two backend weight sets, fireprot first", () => {
    expect(frustrampnnWeightOptions.map((option) => option.value)).toEqual([
      "fireprot",
      "megascale",
    ]);
    for (const option of frustrampnnWeightOptions) {
      expect(option.label).not.toBe("");
    }
  });

  it("names the two input sources", () => {
    expect(pdbSourceSchema.options).toEqual(["pdb_id", "pdb_file"]);
  });
});

describe("frustrampnnFormSchema PDB ID mode", () => {
  it.each(["1UBQ", "1ubq", " 1ubq "])("accepts %j", (pdbId) => {
    expect(
      frustrampnnFormSchema.safeParse({ ...validIdPayload, pdb_id: pdbId })
        .success,
    ).toBe(true);
  });

  it.each(["ABCD", "12", "1UB", "1UBQX"])(
    "rejects %j with the format message",
    (pdbId) => {
      expect(issuesFor({ ...validIdPayload, pdb_id: pdbId })).toEqual([
        expect.objectContaining({
          path: ["pdb_id"],
          message: pdbIdFormatMessage,
        }),
      ]);
    },
  );

  it("requires a PDB ID that is only whitespace", () => {
    expect(issuesFor({ ...validIdPayload, pdb_id: "   " })).toEqual([
      expect.objectContaining({
        path: ["pdb_id"],
        message: "PDB ID is required",
      }),
    ]);
  });

  it("does not require a PDB file in ID mode", () => {
    expect(
      frustrampnnFormSchema.safeParse({ ...validIdPayload, pdb: "" }).success,
    ).toBe(true);
  });
});

describe("frustrampnnFormSchema PDB file mode", () => {
  it("accepts a workspace path", () => {
    expect(frustrampnnFormSchema.safeParse(validFilePayload).success).toBe(
      true,
    );
  });

  it.each(["", "   "])("rejects a PDB file of %j", (pdb) => {
    expect(issuesFor({ ...validFilePayload, pdb })).toEqual([
      expect.objectContaining({
        path: ["pdb"],
        message: "PDB file is required",
      }),
    ]);
  });

  it("ignores a bad PDB ID left over from ID mode", () => {
    expect(
      frustrampnnFormSchema.safeParse({ ...validFilePayload, pdb_id: "ABCD" })
        .success,
    ).toBe(true);
  });
});

describe("frustrampnnFormSchema chains", () => {
  it.each(["", "A", "A C", "A   C", " A C ", "a 1 Z"])("accepts %j", (chains) => {
    expect(
      frustrampnnFormSchema.safeParse({ ...validIdPayload, chains }).success,
    ).toBe(true);
  });

  it.each(["AB", "A,C", "A-C", "A, C"])(
    "rejects %j with the chain message",
    (chains) => {
      expect(issuesFor({ ...validIdPayload, chains })).toEqual([
        expect.objectContaining({ path: ["chains"], message: chainsMessage }),
      ]);
    },
  );

  it("exports the pattern the field checks the trimmed value against", () => {
    expect(frustrampnnChainsPattern.test("A C")).toBe(true);
    expect(frustrampnnChainsPattern.test("")).toBe(true);
    expect(frustrampnnChainsPattern.test(" A")).toBe(false);
    expect(frustrampnnChainsPattern.test("AB")).toBe(false);
  });
});

describe("frustrampnnFormSchema weights and output", () => {
  it("accepts megascale weights", () => {
    expect(
      frustrampnnFormSchema.safeParse({
        ...validIdPayload,
        weights: "megascale",
      }).success,
    ).toBe(true);
  });

  it("rejects weights outside the backend enum", () => {
    expect(issuesFor({ ...validIdPayload, weights: "rosetta" })).toEqual([
      expect.objectContaining({ path: ["weights"] }),
    ]);
  });

  it("rejects an empty output folder", () => {
    expect(issuesFor({ ...validIdPayload, output_path: "" })).toEqual([
      expect.objectContaining({
        path: ["output_path"],
        message: "Output folder is required",
      }),
    ]);
  });

  it("rejects an empty output name", () => {
    expect(issuesFor({ ...validIdPayload, output_file: "" })).toEqual([
      expect.objectContaining({
        path: ["output_file"],
        message: "Output name is required",
      }),
    ]);
  });
});
