import { defaultProteinMpnnFormValues, type ProteinMpnnFormData } from "../proteinmpnn-form-schema";
import { normalizeChains, transformProteinMpnnParams } from "../proteinmpnn-form-utils";

const base: ProteinMpnnFormData = {
  ...defaultProteinMpnnFormValues,
  pdb_id: " 1abc ",
  output_path: " /u/Out ",
  output_file: " run1 ",
};

describe("normalizeChains", () => {
  it("joins chain ids with single spaces, the form ProteinMPNN's argparse splits on", () => {
    expect(normalizeChains(" A, B  C ,,D ")).toBe("A B C D");
    expect(normalizeChains("")).toBe("");
  });
});

describe("transformProteinMpnnParams", () => {
  it("sends the PDB id, uppercased, and no pdb file", () => {
    const params = transformProteinMpnnParams(base);
    expect(params).toMatchObject({ pdb_id: "1ABC", output_path: "/u/Out", output_file: "run1" });
    expect(params).not.toHaveProperty("pdb");
  });

  it("sends the workspace file and no pdb id", () => {
    const params = transformProteinMpnnParams({ ...base, pdb_source: "pdb_file", pdb: " /u/a.pdb ", pdb_id: "1ABC" });
    expect(params).toMatchObject({ pdb: "/u/a.pdb" });
    expect(params).not.toHaveProperty("pdb_id");
  });

  it("uses the backend's key names, string booleans and batch_size 1", () => {
    expect(transformProteinMpnnParams({ ...base, use_soluble_model: true })).toMatchObject({
      model_name: "v_48_020",
      ca_only: "false",
      use_soluble_model: "true",
      backbone_noise: 0,
      num_seq_per_target: 1,
      batch_size: 1,
      sampling_temp: 0.1,
      omit_AAs: "X",
      pssm_multi: 0,
    });
  });

  it("omits pdb_path_chains when blank and sends it space-separated otherwise", () => {
    expect(transformProteinMpnnParams(base)).not.toHaveProperty("pdb_path_chains");
    expect(transformProteinMpnnParams({ ...base, pdb_path_chains: "A, B" })).toMatchObject({
      pdb_path_chains: "A B",
    });
  });

  it("uppercases omit AAs and falls back to X when blank", () => {
    expect(transformProteinMpnnParams({ ...base, omit_AAs: "ac" })).toMatchObject({ omit_AAs: "AC" });
    expect(transformProteinMpnnParams({ ...base, omit_AAs: "" })).toMatchObject({ omit_AAs: "X" });
  });

  it("never sends CA Only for the model that has no CA weights", () => {
    expect(
      transformProteinMpnnParams({ ...base, ca_only: true, model_name: "v_48_030" }),
    ).toMatchObject({ ca_only: "false" });
  });
});
