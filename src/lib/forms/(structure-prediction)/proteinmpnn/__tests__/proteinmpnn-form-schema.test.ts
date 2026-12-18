import {
  defaultProteinMpnnFormValues,
  proteinMpnnFormSchema,
  type ProteinMpnnFormData,
} from "../proteinmpnn-form-schema";

const valid: ProteinMpnnFormData = {
  ...defaultProteinMpnnFormValues,
  pdb_id: "1ABC",
  output_path: "/user@bvbrc/home/Out",
  output_file: "run1",
};

function issues(data: ProteinMpnnFormData) {
  const result = proteinMpnnFormSchema.safeParse(data);
  return result.success ? [] : result.error.issues;
}

describe("proteinMpnnFormSchema", () => {
  it("accepts a PDB id with the defaults", () => {
    expect(proteinMpnnFormSchema.safeParse(valid).success).toBe(true);
  });

  it("defaults to the legacy values", () => {
    expect(defaultProteinMpnnFormValues).toMatchObject({
      pdb_source: "pdb_id",
      model_name: "v_48_020",
      ca_only: false,
      use_soluble_model: false,
      backbone_noise: 0,
      num_seq_per_target: 1,
      sampling_temp: 0.1,
      omit_AAs: "X",
      pssm_multi: 0,
      pdb_path_chains: "",
    });
  });

  it("requires a PDB id and rejects a malformed one", () => {
    expect(issues({ ...valid, pdb_id: "" })).toContainEqual(
      expect.objectContaining({ path: ["pdb_id"], message: "PDB ID is required" }),
    );
    expect(issues({ ...valid, pdb_id: "ZZZZ9" })).toContainEqual(
      expect.objectContaining({
        path: ["pdb_id"],
        message:
          "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ",
      }),
    );
  });

  it("requires a file only when the source is a file", () => {
    expect(issues({ ...valid, pdb_source: "pdb_file", pdb: "" })).toContainEqual(
      expect.objectContaining({ path: ["pdb"], message: "PDB file is required" }),
    );
    expect(
      proteinMpnnFormSchema.safeParse({ ...valid, pdb_source: "pdb_file", pdb: "/u/a.pdb", pdb_id: "" }).success,
    ).toBe(true);
  });

  it("rejects CA Only with model v_48_030", () => {
    expect(issues({ ...valid, ca_only: true, model_name: "v_48_030" })).toContainEqual(
      expect.objectContaining({ path: ["ca_only"] }),
    );
  });

  it("requires output folder and name", () => {
    const paths = issues({ ...valid, output_path: " ", output_file: "" }).map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["output_path", "output_file"]));
  });

  it("bounds the numeric fields", () => {
    expect(issues({ ...valid, num_seq_per_target: 0 })).not.toHaveLength(0);
    expect(issues({ ...valid, num_seq_per_target: 1.5 })).not.toHaveLength(0);
    expect(issues({ ...valid, sampling_temp: 0 })).not.toHaveLength(0);
    expect(issues({ ...valid, backbone_noise: -0.1 })).not.toHaveLength(0);
    expect(issues({ ...valid, pssm_multi: 1.1 })).not.toHaveLength(0);
  });

  it("accepts chains separated by spaces or commas and rejects other characters", () => {
    expect(issues({ ...valid, pdb_path_chains: "A, B C" })).toHaveLength(0);
    expect(issues({ ...valid, pdb_path_chains: "A;B" })).not.toHaveLength(0);
  });

  it("accepts letters only for omit AAs", () => {
    expect(issues({ ...valid, omit_AAs: "ACx" })).toHaveLength(0);
    expect(issues({ ...valid, omit_AAs: "A1" })).not.toHaveLength(0);
  });
});
