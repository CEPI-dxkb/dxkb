import { defaultFrustrampnnFormValues } from "../frustrampnn-form-schema";
import { transformFrustrampnnParams } from "../frustrampnn-form-utils";

describe("transformFrustrampnnParams", () => {
  const base = {
    ...defaultFrustrampnnFormValues,
    output_path: " /u@bvbrc/home ",
    output_file: " run1 ",
  };

  it("sends pdb_id only in ID mode", () => {
    expect(
      transformFrustrampnnParams({
        ...base,
        pdb_source: "pdb_id",
        pdb_id: " 1ubq ",
        pdb: "/ignored.pdb",
        chains: "A  C",
      }),
    ).toEqual({
      pdb_id: "1UBQ",
      weights: "fireprot",
      chains: "A C",
      output_path: "/u@bvbrc/home",
      output_file: "run1",
    });
  });

  it("sends pdb only in file mode", () => {
    const params = transformFrustrampnnParams({
      ...base,
      pdb_source: "pdb_file",
      pdb: " /u@bvbrc/home/a.pdb ",
      pdb_id: "1UBQ",
      weights: "megascale",
    });
    expect(params).toEqual({
      pdb: "/u@bvbrc/home/a.pdb",
      weights: "megascale",
      chains: "",
      output_path: "/u@bvbrc/home",
      output_file: "run1",
    });
    expect(params).not.toHaveProperty("pdb_id");
    expect(params).not.toHaveProperty("pdb_source");
  });

  it("trims the chains and collapses tabs and runs of spaces to one space", () => {
    const params = transformFrustrampnnParams({
      ...base,
      pdb_id: "1UBQ",
      chains: "  A\t B   C ",
    });
    expect(params.chains).toBe("A B C");
  });

  it("never sends the form-only pdb_source in ID mode", () => {
    expect(
      transformFrustrampnnParams({ ...base, pdb_id: "1UBQ" }),
    ).not.toHaveProperty("pdb_source");
  });
});
